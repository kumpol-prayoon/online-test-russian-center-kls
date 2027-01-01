/**
 * api.js — เรียก Backend (Apps Script Web App)
 * รูปแบบ: POST, Content-Type text/plain (ไม่ทำให้เกิด CORS preflight), Token อยู่ใน Body, ไม่ใช้ Cookie
 * ทุกคำขอส่ง clientVersion; ถ้า Server ตอบ VERSION_MISMATCH จะขึ้นแถบให้รีเฟรช
 */
(function () {
  'use strict';
  var A = RLP.api = {};

  /** ข้อผิดพลาดจาก API: code, message, fields, retryAfterSec, requestId */
  function ApiError(code, message, extra) {
    this.name = 'ApiError';
    this.code = code;
    this.message = message;
    Object.assign(this, extra || {});
  }
  ApiError.prototype = Object.create(Error.prototype);
  A.ApiError = ApiError;

  var AUTH_CODES = ['AUTH_REQUIRED', 'AUTH_INVALID', 'AUTH_EXPIRED', 'AUTH_REVOKED', 'AUTH_DEVICE_MISMATCH'];
  var RETRY_CODES = ['LOCK_TIMEOUT', 'NETWORK'];

  /** action ที่อ่านอย่างเดียว ลองใหม่ได้เสมอ */
  function isReadAction(action) {
    return /\.(list|get|me|ping|status)$/.test(action) || action === 'system.ping' || action === 'admin.status';
  }

  /**
   * ตัวบอกสถานะ "ระบบกำลังทำงาน" (ตัวหมุนเล็กมุมขวาบน) — แสดงเมื่อมีคำขอค้างเกิน BUSY_DELAY_MS
   * ไม่บังหน้าจอ ไม่บล็อกการคลิก; คำขอเบื้องหลังที่ทำซ้ำเป็นระยะ (QUIET_ACTIONS หรือ opts.quiet) ไม่แสดง
   */
  var BUSY_DELAY_MS = 300;
  var QUIET_ACTIONS = ['exam.sync', 'assign.monitor'];
  var pending = 0, busyTimer = null, busyEl = null;
  function busyStart() {
    pending++;
    if (pending === 1 && !busyTimer) busyTimer = setTimeout(function () { busyTimer = null; if (pending > 0) showBusy(true); }, BUSY_DELAY_MS);
  }
  function busyEnd() {
    pending = Math.max(0, pending - 1);
    if (pending > 0) return;
    if (busyTimer) { clearTimeout(busyTimer); busyTimer = null; }
    showBusy(false);
  }
  function showBusy(on) {
    if (!busyEl) {
      if (!on) return;
      busyEl = RLP.ui.h('div', { class: 'busy-pill', role: 'status', 'aria-live': 'polite' },
        RLP.ui.h('span', { class: 'spinner' }), ' ', 'กำลังทำงาน…');
      document.body.appendChild(busyEl);
    }
    busyEl.hidden = !on;
  }
  A.isBusy = function () { return pending > 0; };

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function once(action, payload, opts) {
    var body = {
      action: action,
      clientVersion: RLP.session.clientVersion(),
      deviceId: RLP.session.deviceId(),
      token: RLP.session.token(),
      requestId: 'r-' + RLP.util.randomId(20),
      payload: payload || {}
    };
    if (opts.idemKey) body.idemKey = opts.idemKey;
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, RLP.config.REQUEST_TIMEOUT_MS) : null;
    return fetch(RLP.session.apiUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow',
      credentials: 'omit',
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      if (!res.ok) throw new ApiError('NETWORK', 'เซิร์ฟเวอร์ตอบผิดปกติ (' + res.status + ')');
      return res.json().catch(function () {
        throw new ApiError('NETWORK', 'อ่านคำตอบจากเซิร์ฟเวอร์ไม่ได้');
      });
    }, function () {
      throw new ApiError('NETWORK', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองใหม่');
    }).then(function (json) {
      if (json && json.ok === true) return json.data;
      var e = (json && json.error) || {};
      throw new ApiError(e.code || 'INTERNAL_ERROR', e.message || 'ระบบขัดข้อง', {
        fields: e.fields, retryAfterSec: e.retryAfterSec, requestId: json && json.requestId
      });
    }).finally(function () { if (timer) clearTimeout(timer); });
  }

  /**
   * เรียก API
   * @param {string} action
   * @param {Object} payload
   * @param {Object=} opts { idemKey, quiet } — action ที่ Server กำหนดให้ idempotent ต้องส่ง idemKey
   *        (ส่ง idemKey เดิมเมื่อกดซ้ำ Server จะไม่ทำซ้ำ); quiet: true = ไม่แสดงตัวหมุน
   * @return {Promise<Object>} data
   */
  A.call = function (action, payload, opts) {
    opts = opts || {};
    var canRetry = isReadAction(action) || !!opts.idemKey;
    var attempt = 0;
    var run = function () {
      attempt++;
      return once(action, payload, opts).catch(function (err) {
        var retryable = err.code === 'LOCK_TIMEOUT' || (err.code === 'NETWORK' && canRetry);
        if (retryable && attempt < 3) return sleep(attempt * 1500).then(run);
        throw err;
      });
    };
    var quiet = opts.quiet || QUIET_ACTIONS.indexOf(action) >= 0;
    if (!quiet) busyStart();
    return run().finally(function () {
      if (!quiet) busyEnd();
    }).catch(function (err) {
      handleGlobal(err);
      throw err;
    });
  };

  /** ข้อผิดพลาดที่ต้องจัดการทั้งระบบ */
  function handleGlobal(err) {
    if (err.code === 'VERSION_MISMATCH') {
      var b = document.getElementById('banner');
      RLP.ui.clear(b);
      b.appendChild(document.createTextNode('มีเวอร์ชันใหม่ของระบบ '));
      b.appendChild(RLP.ui.h('button', { class: 'btn btn-small', type: 'button', text: 'รีเฟรชหน้าเว็บ',
        onclick: function () { window.location.reload(); } }));
      b.hidden = false;
    } else if (AUTH_CODES.indexOf(err.code) >= 0) {
      RLP.session.clear();
      RLP.router.go('login', err.message);
    } else if (err.code === 'PASSWORD_CHANGE_REQUIRED') {
      RLP.router.go('change-password');
    }
  }
  A.isAuthError = function (err) { return err && AUTH_CODES.indexOf(err.code) >= 0; };
  A.RETRY_CODES = RETRY_CODES;

  /** สร้าง idemKey ใหม่ (เก็บไว้ใช้ซ้ำเมื่อกดปุ่มเดิมอีกครั้ง) */
  A.newIdemKey = function () { return 'k-' + RLP.util.randomId(24); };
})();
