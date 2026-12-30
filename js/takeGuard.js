/**
 * takeGuard.js — เก็บหลักฐานพฤติกรรมระหว่างสอบ (Prompt 6)
 * ---------------------------------------------------------------
 * สิ่งที่ทำ: บันทึก Event ส่งให้ Server เพื่อเป็น "หลักฐานให้ครูพิจารณา" เท่านั้น
 *   - LEAVE: หน้าสอบถูกซ่อน (สลับแอป/แท็บ/ล็อกหน้าจอ — visibilitychange) นานตั้งแต่ LEAVE_MIN_SEC + ระยะเวลาที่ออกไป
 *       หน้าต่างเสียโฟกัสแต่หน้ายังแสดงอยู่ (blur) นับเฉพาะบนคอมพิวเตอร์ และต้องนานตั้งแต่ BLUR_COMPUTER_SEC
 *       เหตุผล (แก้ 2026-12-30): บนมือถือ/แท็บเล็ต การเปลี่ยนภาษาแป้นพิมพ์ ดึงแถบแจ้งเตือน ป๊อปอัปแปลภาษา ทำให้เสียโฟกัส
 *       ทั้งที่ยังอยู่หน้าสอบ → นับผิด ส่วนการสลับแอปจริงบนมือถือทำให้หน้า "ถูกซ่อน" เสมอ จึงยังจับได้
 *   - จอไม่ดับระหว่างสอบ (Screen Wake Lock — iOS 16.4+, Chrome/Android) กันจอล็อกเองตอนอ่านโจทย์นานแล้วถูกนับว่าออก
 *   - FULLSCREEN_EXIT: ออกจากโหมดเต็มจอ (เฉพาะเบราว์เซอร์ที่รองรับ — iPhone/iPad ไม่รองรับ)
 *   - PASTE: วางข้อความ (บันทึกความยาว ไม่บันทึกเนื้อหา) / ถ้าข้อสอบไม่อนุญาตให้วาง จะไม่ให้วาง
 *   - COPY_BLOCKED: พยายามคัดลอกโจทย์
 *   - KEY_SHORTCUT: ปุ่มลัด เช่น PrintScreen, F12, Ctrl+P (บันทึกอย่างเดียว)
 *   - NET_OFFLINE / NET_ONLINE: เน็ตหลุด/กลับมา
 * ข้อจำกัด (ต้องบอกครูตรงๆ): หน้าเว็บกันการโกงหรือการใช้ AI ไม่ได้ 100%
 *   เช่น ถ่ายรูปจอด้วยมือถืออีกเครื่อง หรือเปิดอุปกรณ์อื่นข้างๆ ระบบมองไม่เห็น
 *   การกันคัดลอก/คลิกขวาเป็นแค่ความไม่สะดวก ไม่ใช่ความปลอดภัย ระบบไม่ลงโทษอัตโนมัติ ครูเป็นผู้ตัดสิน
 */
(function () {
  'use strict';
  var G = RLP.takeGuard = {};
  var on = [];          // [target, type, fn] ที่ผูกไว้ (เพื่อถอดตอนออกจากหน้าสอบ)
  var opts = null;
  var awaySince = 0;
  var blurTimer = null;
  var wakeLock = null;
  var LEAVE_MIN_SEC = 2;        // หน้าถูกซ่อนสั้นกว่านี้ไม่นับ (เช่น แจ้งเตือนกระพริบ)
  var BLUR_COMPUTER_SEC = 10;   // คอมพิวเตอร์: เสียโฟกัสต่อเนื่องนานเท่านี้ถึงนับ (สลับภาษา/ป๊อปอัปของระบบใช้ไม่กี่วินาที)

  function bind(t, type, fn, cap) { t.addEventListener(type, fn, !!cap); on.push([t, type, fn, !!cap]); }

  function emit(type, extra) { if (opts && opts.onEvent) opts.onEvent(type, extra || {}); }

  function goneAway() { if (!awaySince) awaySince = Date.now(); }
  function cameBack() {
    if (!awaySince) return;
    var sec = Math.round((Date.now() - awaySince) / 1000);
    awaySince = 0;
    if (sec >= LEAVE_MIN_SEC) emit('LEAVE', { sec: sec });
  }

  /** ขอให้จอไม่ดับระหว่างสอบ (เครื่องที่ไม่รองรับ = ไม่ทำอะไร) — ระบบปล่อยเองเมื่อหน้าถูกซ่อน จึงขอใหม่ตอนกลับมา */
  function keepAwake() {
    try {
      if (!navigator.wakeLock || !navigator.wakeLock.request || wakeLock || document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then(function (l) {
        if (!opts) { l.release().catch(function () {}); return; }
        wakeLock = l;
        l.addEventListener('release', function () { if (wakeLock === l) wakeLock = null; });
      }).catch(function () { /* เครื่องปฏิเสธ (เช่น โหมดประหยัดแบต) */ });
    } catch (e) { /* ไม่รองรับ */ }
  }
  function releaseAwake() {
    if (wakeLock) { var l = wakeLock; wakeLock = null; l.release().catch(function () {}); }
  }

  var SHORTCUTS = { p: 'Ctrl+P', s: 'Ctrl+S', u: 'Ctrl+U', c: 'Ctrl+C', a: 'Ctrl+A' };

  /**
   * เริ่มเฝ้าหน้าสอบ
   * @param {Object} o { root: Element หน้าสอบ, allowPaste: bool, onEvent(type, extra), isActive(): bool }
   */
  G.start = function (o) {
    G.stop();
    opts = o;
    var doc = document;

    // ออกจากหน้าสอบ: หน้าซ่อน (สลับแอป/แท็บ/ล็อกจอ)
    bind(doc, 'visibilitychange', function () {
      if (!opts.isActive()) return;
      if (doc.visibilityState === 'hidden') goneAway(); else { cameBack(); keepAwake(); }
    });
    bind(window, 'pagehide', function () { if (opts.isActive()) goneAway(); });
    bind(window, 'pageshow', function () { if (opts.isActive()) cameBack(); });
    // หน้าต่างเสียโฟกัสแต่หน้ายังแสดงอยู่ — นับเฉพาะคอมพิวเตอร์ (คลิกโปรแกรมอื่นที่วางข้างกัน) เมื่อนานตั้งแต่ BLUR_COMPUTER_SEC
    // มือถือ/แท็บเล็ตไม่นับ: เปลี่ยนภาษาแป้นพิมพ์/แถบแจ้งเตือน/ป๊อปอัประบบ ทำให้เสียโฟกัสได้ทั้งที่ยังทำข้อสอบอยู่
    var countBlur = G.deviceKind() === 'COMPUTER';
    bind(window, 'blur', function () {
      if (!opts.isActive() || !countBlur) return;
      clearTimeout(blurTimer);
      var t = Date.now();
      blurTimer = setTimeout(function () {
        if (!doc.hasFocus() && !awaySince && doc.visibilityState !== 'hidden') awaySince = t;
      }, BLUR_COMPUTER_SEC * 1000);
    });
    bind(window, 'focus', function () { clearTimeout(blurTimer); if (opts.isActive() && doc.visibilityState !== 'hidden') cameBack(); });

    keepAwake();

    // เน็ต
    bind(window, 'offline', function () { emit('NET_OFFLINE'); });
    bind(window, 'online', function () { emit('NET_ONLINE'); });

    // เต็มจอ (เฉพาะที่รองรับ)
    bind(doc, 'fullscreenchange', function () {
      if (opts.isActive() && !doc.fullscreenElement && opts.wantFullscreen) emit('FULLSCREEN_EXIT');
    });

    // วางข้อความ
    bind(doc, 'paste', function (e) {
      if (!opts.isActive()) return;
      var text = '';
      try { text = (e.clipboardData || window.clipboardData).getData('text') || ''; } catch (x) { text = ''; }
      emit('PASTE', { len: text.length, key: opts.allowPaste ? 'allowed' : 'blocked' });
      if (!opts.allowPaste) {
        e.preventDefault();
        RLP.ui.toast('ข้อสอบนี้ไม่อนุญาตให้วางข้อความ กรุณาพิมพ์เอง', 'error');
      }
    }, true);

    // คัดลอก/คลิกขวาที่โจทย์ (ความไม่สะดวกเท่านั้น)
    bind(doc, 'copy', function (e) {
      if (!opts.isActive()) return;
      var t = e.target && e.target.closest ? e.target.closest('input,textarea') : null;
      if (t) return; // คัดลอกจากช่องคำตอบของตัวเองได้
      e.preventDefault();
      emit('COPY_BLOCKED');
    }, true);
    bind(doc, 'contextmenu', function (e) {
      if (!opts.isActive()) return;
      if (e.target && e.target.closest && e.target.closest('.take-q')) e.preventDefault();
    });

    // ปุ่มลัด (บันทึกอย่างเดียว ไม่ห้าม)
    bind(doc, 'keydown', function (e) {
      if (!opts.isActive()) return;
      var key = '';
      if (e.key === 'PrintScreen') key = 'PrintScreen';
      else if (e.key === 'F12') key = 'F12';
      else if ((e.ctrlKey || e.metaKey) && e.shiftKey && /^[ijc]$/i.test(e.key)) key = 'DevTools';
      else if ((e.ctrlKey || e.metaKey) && SHORTCUTS[String(e.key).toLowerCase()]) {
        var inField = e.target && e.target.closest && e.target.closest('input,textarea');
        var k = String(e.key).toLowerCase();
        if (!(inField && (k === 'c' || k === 'a'))) key = SHORTCUTS[k];
      }
      if (key) emit('KEY_SHORTCUT', { key: key });
    }, true);
  };

  /** ขอเต็มจอ (ต้องเรียกจากการกดปุ่มของผู้ใช้) — คืน false ถ้าเครื่องไม่รองรับ (เช่น iPhone/iPad) */
  G.fullscreen = function () {
    var el = document.documentElement;
    if (!el.requestFullscreen || !document.fullscreenEnabled) return false;
    if (opts) opts.wantFullscreen = true;
    el.requestFullscreen().catch(function () { /* ผู้ใช้ปฏิเสธ */ });
    return true;
  };
  G.canFullscreen = function () { return !!(document.documentElement.requestFullscreen && document.fullscreenEnabled); };

  /** เลิกเฝ้า (ส่งแล้ว / ออกจากหน้าสอบ) */
  G.stop = function () {
    on.forEach(function (x) { x[0].removeEventListener(x[1], x[2], x[3]); });
    on = [];
    clearTimeout(blurTimer);
    awaySince = 0;
    releaseAwake();
    if (opts && opts.wantFullscreen && document.fullscreenElement && document.exitFullscreen) {
      opts.wantFullscreen = false;
      document.exitFullscreen().catch(function () {});
    }
    opts = null;
  };

  /** ประเภทอุปกรณ์โดยประมาณ (เพื่อแจ้งเตือนเท่านั้น — ปลอมได้ ไม่ใช่มาตรการความปลอดภัย) */
  G.deviceKind = function () {
    var ua = navigator.userAgent || '';
    var touch = navigator.maxTouchPoints > 1;
    if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touch)) return 'TABLET';
    if (/Android/.test(ua) && !/Mobile/.test(ua)) return 'TABLET';
    if (/iPhone|iPod|Android.*Mobile|Mobile/.test(ua)) return 'PHONE';
    return 'COMPUTER';
  };
})();
