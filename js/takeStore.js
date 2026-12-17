/**
 * takeStore.js — ที่เก็บคำตอบในเครื่องระหว่างสอบ (Prompt 6, D1)
 * ---------------------------------------------------------------
 * - ทุกครั้งที่นักเรียนเปลี่ยนคำตอบ: เก็บลง localStorage ทันที พร้อมเลขลำดับ (rev) ที่เพิ่มขึ้นเรื่อยๆ
 * - ส่งไป Server ซ้ำทุกข้อที่ rev > durableRevision (เลขที่ Server ยืนยันว่าเขียนลง Sheet แล้ว)
 *   → เน็ตหลุด / รีเฟรช / ปิดแท็บ คำตอบยังอยู่ในเครื่อง และส่งต่อเมื่อกลับมาออนไลน์
 * - Event (ออกจากหน้าสอบ เน็ตหลุด ฯลฯ) พักไว้ที่นี่ แล้วส่งไปกับรอบบันทึกถัดไป
 * - ข้อมูลในเครื่องถูกแปลงรูป (XOR + Base64) เพื่อไม่ให้อ่านง่ายเมื่อเปิดดู "เท่านั้น"
 *   นี่ไม่ใช่มาตรการความปลอดภัย: ไม่มีเฉลยหรือคะแนนอยู่ในเครื่อง และ Server ตรวจทุกคำตอบเสมอ
 * - ล้างข้อมูลทิ้งเมื่อส่งข้อสอบสำเร็จ
 */
(function () {
  'use strict';
  var PREFIX = 'rlp.take.';
  var MAX_EVENTS = 300;   // เก็บ Event ค้างส่งในเครื่องไม่เกินเท่านี้ (เก่าสุดถูกตัดทิ้ง)

  function ls() { try { return window.localStorage; } catch (e) { return null; } }

  /* ---------- แปลงรูปข้อมูล (ไม่ใช่การเข้ารหัส) ---------- */
  function mix(text, key) {
    var out = '';
    for (var i = 0; i < text.length; i++) out += String.fromCharCode(text.charCodeAt(i) ^ key.charCodeAt(i % key.length));
    return out;
  }
  function pack(obj, key) {
    var json = JSON.stringify(obj);
    return btoa(mix(unescape(encodeURIComponent(json)), key));
  }
  function unpack(s, key) {
    return JSON.parse(decodeURIComponent(escape(mix(atob(s), key))));
  }

  /**
   * เปิดที่เก็บของ Attempt หนึ่ง
   * @param {string} attemptId
   * @return {Object} store
   */
  function open(attemptId) {
    var key = PREFIX + attemptId;
    var mixKey = 'rlp' + attemptId;
    var d = null;
    var st = ls();
    try { d = st && st.getItem(key) ? unpack(st.getItem(key), mixKey) : null; } catch (e) { d = null; }
    if (!d || d.v !== 1) d = { v: 1, rev: 0, durable: 0, ans: {}, ev: [], marks: {}, submitKey: '' };

    function save() {
      if (!st) return;
      try { st.setItem(key, pack(d, mixKey)); } catch (e) { /* เครื่องเต็ม — ยังส่งจากหน่วยความจำได้ */ }
    }

    var S = {
      /**
       * รวมกับข้อมูลจาก Server (exam.start): คำตอบในเครื่องที่ใหม่กว่า (ยังไม่ถึง Server) ชนะ
       * @param {Object} serverAnswers { index: answer }
       * @param {number} lastRev rev สูงสุดที่ Server รู้จัก
       * @param {number} durable
       * @return {Object} คำตอบที่จะแสดง { index: answer }
       */
      merge: function (serverAnswers, lastRev, durable) {
        var shown = {};
        Object.keys(serverAnswers || {}).forEach(function (k) { shown[k] = serverAnswers[k]; });
        Object.keys(d.ans).forEach(function (k) {
          var x = d.ans[k];
          if (x.r > lastRev) shown[k] = x.a;   // ตอบไว้ในเครื่องแต่ Server ยังไม่ได้รับ
          else delete d.ans[k];                // Server มีแล้ว (หรือมีคำตอบใหม่กว่าจากอีกเครื่อง)
        });
        d.rev = Math.max(d.rev, Number(lastRev) || 0);
        d.durable = Math.max(d.durable, Number(durable) || 0);
        save();
        return shown;
      },
      /** บันทึกคำตอบในเครื่อง → rev ใหม่ */
      set: function (index, answer) {
        d.rev++;
        d.ans[index] = { a: answer, r: d.rev, at: new Date().toISOString(), off: navigator.onLine === false };
        save();
        return d.rev;
      },
      get: function (index) { return d.ans[index] ? d.ans[index].a : undefined; },
      /** คำตอบที่ต้องส่ง (ยังไม่ยืนยันว่าลง Sheet) — สูงสุด max ข้อ */
      pending: function (max) {
        return Object.keys(d.ans).map(function (k) { return { k: k, x: d.ans[k] }; })
          .filter(function (o) { return o.x.r > d.durable; })
          .sort(function (a, b) { return a.x.r - b.x.r; })
          .slice(0, max || 200)
          .map(function (o) { return { index: Number(o.k), rev: o.x.r, at: o.x.at, offline: !!o.x.off, answer: o.x.a }; });
      },
      /** จำนวนคำตอบที่ Server ยังไม่ได้รับเลย (ใช้แสดง "ยังไม่ได้บันทึก") */
      unsentCount: function (sentUpTo) {
        return Object.keys(d.ans).filter(function (k) { return d.ans[k].r > sentUpTo; }).length;
      },
      /** Server ยืนยันเขียนลง Sheet ถึง rev นี้แล้ว */
      ack: function (durable) {
        durable = Number(durable) || 0;
        if (durable <= d.durable) return;
        d.durable = durable;
        Object.keys(d.ans).forEach(function (k) { if (d.ans[k].r <= durable) delete d.ans[k]; });
        save();
      },
      /** Server ปฏิเสธคำตอบข้อนี้ถาวร (รูปแบบผิด / ข้อที่ล็อกแล้ว) → ไม่ส่งซ้ำ */
      drop: function (index, rev) {
        if (d.ans[index] && d.ans[index].r <= rev) { delete d.ans[index]; save(); }
      },
      rev: function () { return d.rev; },
      durable: function () { return d.durable; },

      /* ---------- Event ---------- */
      event: function (type, extra) {
        var e = { type: type, at: new Date().toISOString() };
        Object.keys(extra || {}).forEach(function (k) { e[k] = extra[k]; });
        d.ev.push(e);
        if (d.ev.length > MAX_EVENTS) d.ev = d.ev.slice(-MAX_EVENTS);
        save();
      },
      /** หยิบ Event ไปส่ง (ยังไม่ลบ จนกว่า Server ตอบรับ) */
      peekEvents: function (max) { return d.ev.slice(0, max || 100); },
      doneEvents: function (n) { d.ev = d.ev.slice(n); save(); },
      eventCount: function () { return d.ev.length; },

      /* ---------- ทำเครื่องหมาย "กลับมาดูอีกครั้ง" (อยู่ในเครื่องเท่านั้น) ---------- */
      mark: function (index, on) { if (on) d.marks[index] = 1; else delete d.marks[index]; save(); },
      marked: function (index) { return !!d.marks[index]; },

      /** คีย์ส่งข้อสอบ (ใช้ซ้ำเมื่อกดส่งอีกครั้ง → Server ไม่ส่งซ้ำ) */
      submitKey: function () {
        if (!d.submitKey) { d.submitKey = RLP.api.newIdemKey(); save(); }
        return d.submitKey;
      },
      /** ส่งข้อสอบสำเร็จ → ลบข้อมูลในเครื่อง */
      clear: function () { if (st) st.removeItem(key); }
    };
    return S;
  }

  RLP.takeStore = { open: open };
})();
