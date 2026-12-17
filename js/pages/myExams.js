/**
 * myExams.js — "แบบทดสอบของฉัน" ในหน้าแรกของนักเรียน (Prompt 5)
 * - รายการรอบสอบที่มีชื่อเรา: กำลังเปิด / รอเปิด (นับถอยหลัง) / ปิดแล้วไม่เกิน 14 วัน
 * - ปุ่ม "เข้าสอบ" → ใส่รหัส 6 หลัก (ถ้ารอบใช้รหัส) → exam.checkEntry
 * - ก่อนเวลาเปิด Server ไม่ส่งเนื้อหาข้อสอบใดๆ มาเลย ตัวนับถอยหลังเป็นแค่การแสดงผล Server ตัดสินเวลาจริง
 * - ผ่านการตรวจแล้ว → ไปหน้าทำข้อสอบ #take/<assignmentId> (Prompt 6, takeExam.js)
 * - Prompt 9: แสดงคะแนนรวม/ร้อยละ หรือ "รอครูตรวจ" ตามที่ Server อนุญาต (x.result)
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h;
  var timer = null;
  var data = null;

  var MY = {
    NOT_STARTED: ['ยังไม่ได้ทำ', 'gray'], IN_PROGRESS: ['ทำค้างอยู่', 'info'], PAUSED: ['ครูหยุดไว้ชั่วคราว', 'warn'],
    SUBMITTED: ['ส่งแล้ว', 'ok'], TIMED_OUT: ['หมดเวลา ส่งแล้ว', 'ok'], PENDING_REVIEW: ['ส่งแล้ว รอครูตรวจ', 'ok'],
    GRADED: ['ตรวจแล้ว', 'ok'], ABSENT: ['ไม่ได้เข้าสอบ', 'error']
  };

  function stop() { if (timer) { clearTimeout(timer); timer = null; } }
  function onHome() { var x = window.location.hash; return x === '' || x === '#' || x === '#home'; }

  /** กล่องที่หน้าแรกใส่ไว้ แล้วโหลดรายการเข้ามา */
  function box() {
    stop();
    var el = h('div', { id: 'myExams' }, h('div', { class: 'card' }, h('h2', { text: 'แบบทดสอบของฉัน' }), UI.loading()));
    setTimeout(load, 0);
    return el;
  }

  function load() {
    RLP.api.call('student.exams.list', {}).then(function (d) {
      data = d;
      draw();
    }).catch(function (err) {
      var el = document.getElementById('myExams');
      if (el) UI.clear(el).appendChild(h('div', { class: 'card' }, h('h2', { text: 'แบบทดสอบของฉัน' }), UI.errorBox(err),
        h('button', { class: 'btn', type: 'button', text: 'ลองใหม่', onclick: load })));
    });
  }

  function draw() {
    stop();
    var el = document.getElementById('myExams');
    if (!el || !data) return;
    var items = data.items;
    var open = items.filter(function (x) { return x.phase === 'OPEN'; });
    var soon = items.filter(function (x) { return x.phase === 'UPCOMING'; });
    var done = items.filter(function (x) { return x.phase === 'CLOSED'; });
    UI.clear(el);
    UI.append(el, h('div', { class: 'card' },
      h('div', { class: 'mon-head' }, h('h2', { text: 'แบบทดสอบของฉัน' }),
        h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: '↻ รีเฟรช', onclick: function () { load(); } })),
      items.length ? null : h('p', { class: 'muted', text: 'ยังไม่มีแบบทดสอบที่เปิดให้ทำ ครูจะแจ้งเมื่อพร้อม' }),
      open.length ? [h('h3', { text: 'เปิดให้ทำตอนนี้' }), h('div', { class: 'exam-cards' }, open.map(card))] : null,
      soon.length ? [h('h3', { text: 'กำลังจะเปิด' }), h('div', { class: 'exam-cards' }, soon.map(card))] : null,
      done.length ? [h('h3', { text: 'ปิดแล้ว' }), h('div', { class: 'exam-cards' }, done.map(card))] : null));

    // นับถอยหลังทุก 30 วินาที / ถามรายการใหม่เมื่อถึงเวลาเปิดหรือปิด
    var next = 30000;
    var edge = items.some(function (x) {
      var t = RLP.rounds.parse(x.phase === 'UPCOMING' ? x.openAt : x.phase === 'OPEN' ? x.closeAt : null);
      return t && t.getTime() - Date.now() < 30000;
    });
    timer = setTimeout(function () {
      if (!onHome() || !document.getElementById('myExams')) return stop();
      if (edge) load(); else draw();
    }, edge ? 5000 + Math.random() * 10000 : next);
  }

  function card(x) {
    var R = RLP.rounds;
    var my = MY[x.myStatus] || [x.myStatus, 'gray'];
    var lines = [];
    if (x.phase === 'UPCOMING') {
      lines.push(h('div', { class: 'countdown', text: 'เปิด' + R.until(x.openAt).replace('อีก', 'ใน') }));
      lines.push(h('div', { class: 'small muted', text: 'เปิด ' + RLP.util.thaiDateTime(x.openAt) + ' · ปิด ' + RLP.util.thaiDateTime(x.closeAt) }));
    } else if (x.phase === 'OPEN') {
      lines.push(h('div', { class: 'small', text: 'ปิดรับ ' + RLP.util.thaiDateTime(x.closeAt) + ' (' + R.until(x.closeAt).replace('อีก ', 'เหลือ ') + ')' }));
      if (x.lateUntil) lines.push(h('div', { class: 'small muted', text: 'ต้องเข้าสอบก่อน ' + RLP.util.thaiDateTime(x.lateUntil) }));
    } else {
      lines.push(h('div', { class: 'small muted', text: 'ปิดแล้ว ' + RLP.util.thaiDateTime(x.closeAt) }));
    }
    var meta = 'เวลาทำ ' + x.durationMin + ' นาที' + (x.extraMin ? ' (+' + x.extraMin + ' นาที)' : '') +
      (x.maxAttempts > 1 ? ' · ทำแล้ว ' + x.attemptsUsed + '/' + x.maxAttempts + ' ครั้ง' : '') + (x.codeRequired ? ' · ใช้รหัสเข้าสอบ' : '');
    var btn = null;
    if (x.canEnter) {
      var resume = x.myStatus === 'IN_PROGRESS' || x.myStatus === 'PAUSED';
      btn = h('button', { class: 'btn btn-primary btn-block', type: 'button', text: resume ? 'ทำต่อ' : 'เข้าสอบ',
        onclick: function () { enter(x, resume); } });
    } else if (x.phase === 'OPEN' && x.myStatus === 'NOT_STARTED' && x.lateUntil && R.parse(x.lateUntil) < new Date()) {
      btn = h('p', { class: 'small text-error', text: 'เลยเวลาเข้าสอบแล้ว ติดต่อครู' });
    }
    return h('div', { class: 'exam-card phase-' + x.phase.toLowerCase() },
      h('div', { class: 'exam-card-head' }, h('strong', { text: x.title }), UI.badge(my[0], my[1])),
      h('div', { class: 'small muted', text: x.subjectCode + ' ' + x.subjectName }),
      lines, h('div', { class: 'small', text: meta }), resultLine(x.result), btn);
  }

  /**
   * ผลสอบ (Prompt 9): Server ส่งเฉพาะคะแนนรวม + ร้อยละ และเฉพาะเมื่อถึงเวลาที่ครูตั้งให้เห็น
   * ไม่มีเฉลยหรือคะแนนรายข้อในข้อมูลนี้
   */
  var RESULT_WHEN = { AFTER_CLOSE: 'คะแนนจะแสดงหลังปิดรอบสอบ', ON_RELEASE: 'คะแนนจะแสดงเมื่อครูประกาศ' };
  function resultLine(r) {
    if (!r) return null;
    if (r.state === 'READY') {
      return h('div', { class: 'my-score' }, h('span', { text: 'คะแนน ' }),
        h('strong', { text: r.points + '/' + r.maxPoints }), r.percent !== null ? h('span', { text: ' (' + r.percent + '%)' }) : null);
    }
    if (r.state === 'PENDING') return h('div', { class: 'small text-warn', text: 'รอครูตรวจ' });
    return h('div', { class: 'small muted', text: RESULT_WHEN[r.when] || 'คะแนนจะแสดงเมื่อครูประกาศ' });
  }

  /* ---------------- เข้าสอบ ---------------- */

  function enter(x, resume) {
    if (!x.codeRequired || resume) return check(x, '', null, function () {});
    var code = h('input', { type: 'text', name: 'accessCode', inputmode: 'numeric', autocomplete: 'off', maxlength: 6,
      pattern: '[0-9]*', class: 'code-input mono', placeholder: '______', 'aria-label': 'รหัสเข้าสอบ 6 หลัก' });
    code.addEventListener('input', function () { code.value = code.value.replace(/\D/g, '').substring(0, 6); });
    var err = h('div');
    var go = function (close) {
      if (code.value.length !== 6) { UI.clear(err).appendChild(UI.alert('error', 'กรุณาใส่รหัส 6 หลักที่ครูประกาศ')); return; }
      check(x, code.value, err, close);
    };
    code.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(function () { m.close(); }); } });
    var m = UI.modal('เข้าสอบ: ' + x.title, [
      h('p', { text: 'ใส่รหัสเข้าสอบ 6 หลักที่ครูประกาศในห้องสอบ' }), code, err], [
      { text: 'ยกเลิก', kind: 'btn-ghost' },
      { text: 'เข้าสอบ', kind: 'btn-primary', onClick: go }]);
  }

  function check(x, code, errBox, close) {
    var p = { assignmentId: x.assignmentId };
    if (code) p.accessCode = code;
    RLP.api.call('exam.checkEntry', p).then(function (r) {
      if (typeof close === 'function') close();
      // บัตรเข้าสอบอยู่ในหน่วยความจำของแท็บนี้เท่านั้น (หมดอายุใน 10 นาที ใช้ได้ครั้งเดียว)
      RLP.state.entryTicket = { assignmentId: r.assignmentId, ticket: r.ticket, exp: Date.now() + r.expiresInSec * 1000,
        rules: r.rules, resume: r.resume };
      stop();
      RLP.router.go('take/' + encodeURIComponent(r.assignmentId));
    }).catch(function (e) {
      var msg = e.message;
      if (e.code === 'ACCESS_CODE_LOCKED' && e.retryAfterSec) msg += ' (ลองใหม่ได้ในอีก ' + Math.ceil(e.retryAfterSec / 60) + ' นาที)';
      if (errBox) UI.clear(errBox).appendChild(UI.alert('error', msg));
      else UI.toast(msg, 'error');
      if (['EXAM_CLOSED', 'EXAM_TOO_LATE', 'NO_ATTEMPTS_LEFT', 'NOT_ELIGIBLE', 'EXAM_NOT_OPEN'].indexOf(e.code) >= 0) load();
    });
  }

  RLP.myExams = { box: box };
})();
