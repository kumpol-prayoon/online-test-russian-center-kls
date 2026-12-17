/**
 * rounds.js — รอบสอบ (Prompt 5)
 *   #rounds          รายการรอบสอบ (เปิดอยู่ / รอเปิด / ปิดแล้ว)
 *   #round/<id>      หน้าติดตามรอบสอบ: ตัวเลขสรุป, รหัสเข้าสอบ, รายชื่อ + สถานะ (ถามใหม่ทุก 20 วินาที)
 * ตัวช่วยเวลา (RLP.rounds.*) ใช้ร่วมกับ assign.js และ myExams.js
 * การซ่อนปุ่มตามสิทธิ์เป็นแค่ความสะดวก Server ตรวจสิทธิ์ เวลา และสถานะทุกคำขอเสมอ
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h;

  /* ---------------- เวลา (ใช้เวลาไทยเสมอ ไม่ขึ้นกับเขตเวลาของเครื่อง) ---------------- */

  var FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false });

  /** Date → "YYYY-MM-DDTHH:mm" (เวลาไทย) สำหรับช่อง datetime-local */
  function toInput(d) {
    var p = {};
    FMT.formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
    var hh = p.hour === '24' ? '00' : p.hour;
    return p.year + '-' + p.month + '-' + p.day + 'T' + hh + ':' + p.minute;
  }
  /** "YYYY-MM-DDTHH:mm" (เวลาไทย) หรือ ISO → Date */
  function parse(s) {
    if (!s) return null;
    var t = String(s);
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t)) t += ':00+07:00';
    var d = new Date(t);
    return isNaN(d.getTime()) ? null : d;
  }
  /** เวลาปัจจุบันปัดขึ้นเป็นนาทีที่หาร 5 ลงตัว */
  function nowRounded(addMin) {
    var d = new Date(Date.now() + (addMin || 0) * 60000);
    d.setSeconds(0, 0);
    var m = d.getMinutes();
    if (m % 5) d.setMinutes(m + (5 - (m % 5)));
    return d;
  }
  function addMin(s, m) { var d = parse(s); return d ? toInput(new Date(d.getTime() + m * 60000)) : ''; }
  function minutesBetween(a, b) { var x = parse(a), y = parse(b); return x && y ? Math.round((y - x) / 60000) : NaN; }

  /** "อีก 2 ชม. 5 นาที" (แสดงผลเท่านั้น — Server ตัดสินเวลาจริง) */
  function until(iso) {
    var d = parse(iso);
    if (!d) return '';
    var m = Math.round((d.getTime() - Date.now()) / 60000);
    if (m <= 0) return 'ถึงเวลาแล้ว';
    var days = Math.floor(m / 1440), hrs = Math.floor((m % 1440) / 60), mins = m % 60;
    return 'อีก ' + (days ? days + ' วัน ' : '') + (hrs ? hrs + ' ชม. ' : '') + (days ? '' : mins + ' นาที');
  }

  var PHASE = { UPCOMING: ['รอเปิด', 'info'], OPEN: ['กำลังเปิด', 'ok'], CLOSED: ['ปิดแล้ว', 'gray'], CANCELLED: ['ยกเลิกแล้ว', 'error'] };
  var STUDENT = {
    NOT_STARTED: ['ยังไม่เข้าสอบ', 'gray'], IN_PROGRESS: ['กำลังสอบ', 'info'], PAUSED: ['หยุดชั่วคราว (ครูล็อก)', 'warn'],
    SUBMITTED: ['ส่งแล้ว', 'ok'], TIMED_OUT: ['หมดเวลา (ส่งอัตโนมัติ)', 'ok'], PENDING_REVIEW: ['รอครูตรวจ', 'warn'],
    GRADED: ['ตรวจแล้ว', 'ok'], CANCELLED: ['ยกเลิก', 'error'], ABSENT: ['ขาดสอบ', 'error']
  };
  function phaseBadge(p) { var x = PHASE[p] || [p, 'gray']; return UI.badge(x[0], x[1]); }
  function studentBadge(s) { var x = STUDENT[s] || [s, 'gray']; return UI.badge(x[0], x[1]); }
  function when(a) {
    return RLP.util.thaiDateTime(a.openAt) + ' – ' + RLP.util.thaiDateTime(a.closeAt);
  }

  RLP.rounds = { toInput: toInput, parse: parse, nowRounded: nowRounded, addMin: addMin, minutesBetween: minutesBetween,
    until: until, phaseBadge: phaseBadge, studentBadge: studentBadge, STUDENT: STUDENT, when: when };

  /* ---------------- #rounds รายการ ---------------- */

  function filters() {
    RLP.state.roundFilters = RLP.state.roundFilters || { phase: '' };
    return RLP.state.roundFilters;
  }

  function renderList() {
    UI.mount(UI.pageHeader('รอบสอบ'), UI.loading());
    var f = filters();
    var p = {};
    if (f.phase) p.phase = f.phase;
    RLP.api.call('assign.list', p).then(drawList).catch(function (err) { UI.mount(UI.pageHeader('รอบสอบ'), UI.errorBox(err)); });
  }

  function drawList(d) {
    var f = filters();
    var flash = RLP.router.takeFlash();
    var tabs = UI.tabs([{ key: '', label: 'ทั้งหมด' }, { key: 'OPEN', label: 'กำลังเปิด' }, { key: 'UPCOMING', label: 'รอเปิด' },
      { key: 'CLOSED', label: 'ปิดแล้ว' }], f.phase, function (k) { f.phase = k; renderList(); });
    var cols = [
      { label: 'รอบสอบ', get: function (a) {
        return h('div', null, h('a', { href: '#round/' + encodeURIComponent(a.assignmentId), text: a.title }),
          h('div', { class: 'small muted', text: a.subjectCode + (a.customTitle ? ' · ' + a.examTitle : '') }));
      } },
      { label: 'ผู้สอบ', get: function (a) { return h('span', null, a.targetText, h('div', { class: 'small muted', text: a.eligibleCount + ' คน' })); } },
      { label: 'เวลา', get: function (a) {
        return h('span', { class: 'small' }, when(a),
          a.phase === 'UPCOMING' ? h('div', { class: 'muted', text: 'เปิด' + until(a.openAt).replace('อีก', 'ใน') }) : null);
      } },
      { label: 'ส่งแล้ว', get: function (a) { return a.submittedCount + ' / ' + a.eligibleCount; } },
      { label: 'สถานะ', get: function (a) { return phaseBadge(a.phase); } },
      { label: 'รหัสเข้าสอบ', get: listCode },
      { label: '', get: function (a) { return h('a', { class: 'btn btn-small', href: '#round/' + encodeURIComponent(a.assignmentId), text: a.phase === 'OPEN' ? 'ติดตาม' : 'เปิด' }); } }
    ];
    UI.mount(
      UI.pageHeader('รอบสอบ', 'แจกข้อสอบได้จากหน้า "ข้อสอบ" → เปิดข้อสอบที่เผยแพร่แล้ว → "แจกข้อสอบ"',
        h('a', { class: 'btn btn-primary', href: '#exams', text: '+ แจกข้อสอบ' })),
      flash ? UI.alert('ok', flash) : null,
      tabs,
      h('div', { class: 'card' }, UI.table(cols, d.items, f.phase ? 'ไม่มีรอบสอบในสถานะนี้' : 'ยังไม่มีรอบสอบ — ไปที่หน้า "ข้อสอบ" แล้วกด "แจก" ที่ข้อสอบที่เผยแพร่แล้ว')));
  }

  /** ช่องรหัสเข้าสอบในรายการรอบ: แสดงรหัสตัวโต หรือปุ่มสร้างรหัสได้ทันที */
  function listCode(a) {
    if (a.phase !== 'OPEN' && a.phase !== 'UPCOMING') return h('span', { class: 'muted small', text: '-' });
    if (!a.codeRequired) return h('span', { class: 'muted small', text: 'ไม่ใช้รหัส' });
    var c = a.code;
    if (!c) return h('a', { class: 'small', href: '#round/' + encodeURIComponent(a.assignmentId), text: 'ดูในหน้ารอบ' });
    if (c.valid && c.code) {
      return h('span', null, h('strong', { class: 'acode-sm mono', text: c.code.replace(/(\d{3})(\d{3})/, '$1 $2') }),
        h('div', { class: 'small muted', text: 'ถึง ' + RLP.util.thaiDateTime(c.expiresAt) }));
    }
    var make = h('button', { class: 'btn btn-small btn-primary', type: 'button', text: c.valid ? 'สร้างรหัสใหม่' : 'สร้างรหัส',
      title: 'อายุรหัสตามที่ตั้งไว้ในรอบ (' + (a.codeTtlMin ? a.codeTtlMin + ' นาที' : 'จนปิดรอบ') + ')',
      onclick: function (ev) {
        UI.busy(ev.currentTarget, RLP.api.call('assign.code.new', { assignmentId: a.assignmentId }).then(function () {
          UI.toast('สร้างรหัสแล้ว'); renderList();
        }).catch(function (x) { UI.toast(x.message, 'error'); }));
      } });
    return h('span', null, make, c.valid && c.lost ? h('div', { class: 'small muted', text: 'รหัสเดิมยังใช้ได้แต่ดูซ้ำไม่ได้' }) : null);
  }

  /* ---------------- #round/<id> หน้าติดตาม ---------------- */

  var mon = { id: '', timer: null, data: null, asg: null };

  function stopPoll() { if (mon.timer) { clearTimeout(mon.timer); mon.timer = null; } }

  function renderRound(params) {
    stopPoll();
    mon.id = params[0] || '';
    mon.data = null; mon.asg = null;
    UI.mount(UI.pageHeader('รอบสอบ'), UI.loading());
    RLP.api.call('assign.get', { assignmentId: mon.id }).then(function (d) {
      mon.asg = d.assignment;
      drawRound();
      if (mon.asg.canProctor) poll(true);
    }).catch(function (err) {
      UI.mount(UI.pageHeader('รอบสอบ'), UI.errorBox(err), h('a', { class: 'btn', href: '#rounds', text: '‹ กลับรายการรอบสอบ' }));
    });
  }

  /** ถามสถานะใหม่ทุก pollSec วินาที เฉพาะตอนที่ยังอยู่หน้านี้และหน้าจอเปิดอยู่ */
  function poll(first) {
    stopPoll();
    var here = function () { return window.location.hash === '#round/' + encodeURIComponent(mon.id) || window.location.hash === '#round/' + mon.id; };
    if (!here()) return;
    var next = function (sec) {
      mon.timer = setTimeout(function () { if (here()) { if (document.hidden) next(5); else poll(false); } }, sec * 1000);
    };
    RLP.api.call('assign.monitor', { assignmentId: mon.id }).then(function (m) {
      if (!here()) return;
      mon.data = m;
      if (mon.asg && m.phase !== mon.asg.phase) mon.asg.phase = m.phase;
      drawMonitor();
      next(m.pollSec || 20);
    }).catch(function (err) {
      if (!here()) return;
      var box = document.getElementById('monBox');
      if (box && first) UI.clear(box).appendChild(UI.errorBox(err));
      next(30);
    });
  }

  function drawRound() {
    var a = mon.asg;
    var flash = RLP.router.takeFlash();
    var actions = [];
    if (a.canEdit && a.phase !== 'CANCELLED') {
      actions.push(h('a', { class: 'btn', href: '#assign-edit/' + encodeURIComponent(a.assignmentId), text: 'แก้ไขรอบ' }));
      if (a.phase === 'OPEN') actions.push(h('button', { class: 'btn', type: 'button', text: 'เลื่อนเวลาปิด', onclick: extendClose }));
      if (a.phase === 'OPEN') actions.push(h('button', { class: 'btn', type: 'button', text: 'ปิดรอบตอนนี้', onclick: closeNow }));
      if (a.phase === 'CLOSED') actions.push(h('button', { class: 'btn btn-primary', type: 'button', text: 'เปิดรอบต่อ', onclick: reopen }));
      actions.push(h('button', { class: 'btn btn-ghost', type: 'button', text: 'ยกเลิกรอบ', onclick: cancelRound }));
    }
    var info = h('dl', { class: 'kv' },
      h('dt', { text: 'ข้อสอบ' }), h('dd', null, h('a', { href: '#exam/' + encodeURIComponent(a.examId), text: a.examTitle }),
        ' ', h('span', { class: 'muted small', text: 'v' + a.examVersion })),
      h('dt', { text: 'ผู้สอบ' }), h('dd', { text: a.targetText + ' (' + a.eligibleCount + ' คน)' }),
      h('dt', { text: 'เปิด – ปิด' }), h('dd', { text: when(a) }),
      h('dt', { text: 'เวลาทำข้อสอบ' }), h('dd', { text: a.durationMin + ' นาที' + (a.lateLimitMin ? ' · เข้าสายได้ไม่เกิน ' + a.lateLimitMin + ' นาที' : '') +
        (a.maxAttempts > 1 ? ' · สอบได้ ' + a.maxAttempts + ' ครั้ง' : '') }),
      a.extraMin.length ? h('dt', { text: 'เวลาเพิ่มรายคน' }) : null,
      a.extraMin.length ? h('dd', { text: a.extraMin.map(function (x) { return (x.name || x.studentCode) + ' +' + x.min + ' นาที'; }).join(', ') }) : null,
      a.note ? h('dt', { text: 'หมายเหตุ' }) : null, a.note ? h('dd', { text: a.note }) : null);
    UI.mount(
      UI.pageHeader(a.title, a.subjectCode + ' ' + a.subjectName, actions),
      flash ? UI.alert('ok', flash) : null,
      h('div', { id: 'codeBox' }),
      h('div', { class: 'card' }, h('div', { class: 'round-status' }, phaseBadge(a.phase),
        a.phase === 'UPCOMING' ? h('span', { class: 'muted', text: ' เปิด' + until(a.openAt).replace('อีก', 'ใน') }) : null), info),
      h('div', { id: 'monBox' }, a.canProctor ? UI.loading('กำลังโหลดสถานะผู้สอบ…') : UI.alert('info', 'คุณไม่มีสิทธิ์คุมสอบในรอบนี้')),
      h('p', null, h('a', { href: '#rounds', text: '‹ กลับรายการรอบสอบ' })));
  }

  function drawMonitor() {
    var box = document.getElementById('monBox');
    if (!box) return;
    var m = mon.data, c = m.counts;
    var tile = function (n, label, kind) { return h('div', { class: 'stat stat-' + (kind || 'gray') }, h('strong', { text: String(n) }), h('span', { text: label })); };
    var stats = h('div', { class: 'stats' },
      tile(c.eligible, 'มีสิทธิ์สอบ'), tile(c.entered, 'เข้าสอบแล้ว', 'info'), tile(c.inProgress, 'กำลังสอบ', 'info'),
      tile(c.submitted, 'ส่งแล้ว', 'ok'), tile(c.notEntered, 'ยังไม่เข้า', c.notEntered ? 'warn' : 'gray'),
      c.absent ? tile(c.absent, 'ขาดสอบ', 'error') : null, tile(c.flagged, 'มีเหตุผิดปกติ', c.flagged ? 'error' : 'gray'),
      tile(c.graded, 'ตรวจแล้ว'));
    var cols = [
      { label: 'เลขที่', get: function (s) { return s.classNo || '-'; } },
      { label: 'รหัส', get: function (s) { return h('span', { class: 'mono', text: s.studentCode }); } },
      { label: 'ชื่อ', get: function (s) { return h('span', null, s.name, s.groupName ? h('div', { class: 'small muted', text: s.groupName }) : null); } },
      { label: 'สถานะ', get: function (s) {
        var marks = [];
        if (s.leaves) marks.push(UI.badge('ออกจากหน้าสอบ ' + s.leaves + ' ครั้ง', 'warn'));
        if (s.deviceChanged) marks.push(UI.badge('เปลี่ยนเครื่อง', 'warn'));
        if (s.flags && !marks.length) marks.push(UI.badge('⚑ มีเหตุผิดปกติ', 'error'));
        return h('span', { class: 'mon-status' }, studentBadge(s.status), marks.map(function (b) { return [' ', b]; }));
      } },
      { label: 'เวลา', get: function (s) {
        var t = s.submittedAt ? 'ส่ง ' + RLP.util.thaiDateTime(s.submittedAt) : s.startedAt ? 'เริ่ม ' + RLP.util.thaiDateTime(s.startedAt) : '';
        return h('span', { class: 'small' }, t, s.extraMin ? h('div', { class: 'muted', text: 'เวลาเพิ่ม +' + s.extraMin + ' นาที' }) : null);
      } },
      // Prompt 6 (D4): ระบบหยุดการสอบชั่วคราวเมื่อออกจากหน้าสอบเกินกำหนด → ครูพิจารณาแล้วกดปลดล็อก (คืนเวลาที่ถูกหยุด)
      { label: '', get: function (s) {
        if (s.status !== 'PAUSED' || !s.attemptId || !RLP.session.can('proctor', 'write')) return null;
        return h('button', { class: 'btn btn-small btn-primary', type: 'button', text: 'ปลดล็อก', onclick: function () { unlock(s); } });
      } }
    ];
    var cbox = document.getElementById('codeBox');
    if (cbox) { UI.clear(cbox); var cc = codeCard(m); if (cc) cbox.appendChild(cc); }
    UI.clear(box);
    UI.append(box, [
      h('div', { class: 'card' }, h('div', { class: 'mon-head' }, h('h2', { text: 'ผู้สอบ' }),
        h('span', { class: 'small muted', text: 'อัปเดต ' + RLP.util.thaiDateTime(m.builtAt) + ' · รีเฟรชเองทุก ' + m.pollSec + ' วินาที' })),
        stats,
        h('p', { class: 'hint', text: 'ข้อมูลการออกจากหน้าสอบอาจช้ากว่าจริงไม่เกิน 1 นาที เป็นหลักฐานให้ครูพิจารณาเท่านั้น ระบบไม่ลงโทษเอง' }),
        UI.table(cols, m.students, 'ยังไม่มีนักเรียนในรอบนี้ (ตรวจกลุ่มเรียนว่ามีรายชื่อหรือไม่)'))
    ]);
  }

  /** ปลดล็อกการสอบที่ระบบหยุดไว้ (ต้องใส่เหตุผล → AuditLog) */
  function unlock(s) {
    UI.askReason('ปลดล็อกการสอบ: ' + (s.name || s.studentCode),
      'นักเรียนออกจากหน้าสอบ ' + (s.leaves || 0) + ' ครั้ง ระบบจึงหยุดไว้ชั่วคราว เมื่อปลดล็อก นักเรียนทำต่อได้และได้เวลาที่ถูกหยุดคืน',
      'ปลดล็อก').then(function (reason) {
      if (!reason) return;
      RLP.api.call('exam.unlock', { attemptId: s.attemptId, reason: reason }).then(function (r) {
        UI.toast('ปลดล็อกแล้ว' + (r && r.refundMin ? ' (คืนเวลา ' + r.refundMin + ' นาที)' : ''));
        poll(false);
      }).catch(function (x) { UI.toast(x.message, 'error'); });
    });
  }

  /** การ์ดรหัสเข้าสอบ: แสดงตัวใหญ่ให้ประกาศในห้อง + ปุ่มสร้างใหม่ */
  function codeCard(m) {
    var c = m.code;
    if (!c.required) return null;
    var canMake = mon.asg.canProctor && m.phase !== 'CANCELLED' && m.active !== false || (m.phase === 'UPCOMING' && mon.asg.canProctor);
    var ttl = UI.select('ttl', [{ value: '10', label: 'ใช้ได้ 10 นาที' }, { value: '30', label: 'ใช้ได้ 30 นาที' },
      { value: '60', label: 'ใช้ได้ 60 นาที' }, { value: '0', label: 'ใช้ได้จนปิดรอบ' }], String(mon.asg.codeTtlMin));
    ttl.setAttribute('aria-label', 'อายุรหัส');
    var make = h('button', { class: 'btn ' + (c.valid ? '' : 'btn-primary'), type: 'button', text: c.valid ? 'สร้างรหัสใหม่' : 'สร้างรหัสเข้าสอบ',
      onclick: function (ev) {
        UI.busy(ev.currentTarget, RLP.api.call('assign.code.new', { assignmentId: mon.id, ttlMin: Number(ttl.value) }).then(function (r) {
          mon.data.code = { required: true, code: r.code, expiresAt: r.expiresAt, valid: true, lost: false };
          mon.asg.codeTtlMin = Number(ttl.value);
          drawMonitor();
          UI.toast('สร้างรหัสใหม่แล้ว รหัสเดิมใช้ไม่ได้ทันที');
        }).catch(function (x) { UI.toast(x.message, 'error'); }));
      } });
    var body;
    if (c.valid && c.code) {
      body = [h('div', { class: 'acode mono', text: c.code.replace(/(\d{3})(\d{3})/, '$1 $2') }),
        h('div', { class: 'muted', text: 'หมดอายุ ' + RLP.util.thaiDateTime(c.expiresAt) })];
    } else if (c.valid && c.lost) {
      body = [h('p', { class: 'muted', text: 'รหัสเดิมยังใช้ได้ แต่ระบบไม่ได้เก็บตัวรหัสไว้ให้ดูซ้ำแล้ว ถ้าต้องการดูรหัสให้กด "สร้างรหัสใหม่"' })];
    } else {
      body = [h('p', { class: 'muted', text: m.phase === 'CLOSED' || m.phase === 'CANCELLED' ? 'รอบนี้ปิดแล้ว' :
        'ยังไม่มีรหัส — กดสร้างเมื่อพร้อมให้นักเรียนเข้าสอบ แล้วประกาศรหัสในห้องสอบ' })];
    }
    return h('div', { class: 'card code-card' }, h('h2', { text: 'รหัสเข้าสอบ' }), body,
      canMake && m.phase !== 'CLOSED' && m.phase !== 'CANCELLED' ? h('div', { class: 'actions' }, ttl, make) : null,
      h('p', { class: 'hint', text: 'นักเรียนใส่ผิด 5 ครั้งจะถูกล็อก 10 นาที และขึ้นธงในรายชื่อ' }));
  }

  /* ---------------- คำสั่งของรอบ ---------------- */

  function after(msg) { return function (r) { UI.toast(msg); mon.asg = null; renderRound([mon.id]); return r; }; }

  function dtModal(title, message, initial, okText, withReason, onOk) {
    var dt = h('input', { type: 'datetime-local', name: 'closeAt', value: initial });
    var ta = withReason ? h('textarea', { rows: 2, maxlength: 300, placeholder: 'เหตุผล (บันทึกในประวัติ)' }) : null;
    var err = h('div');
    var quick = h('div', { class: 'row-actions' }, [10, 15, 30].map(function (n) {
      return h('button', { class: 'btn btn-small', type: 'button', text: '+' + n + ' นาที', onclick: function () { dt.value = addMin(dt.value || toInput(new Date()), n); } });
    }));
    UI.modal(title, [message ? h('p', { text: message }) : null, UI.field('เวลาปิดใหม่', dt), quick, ta ? UI.field('เหตุผล', ta) : null, err], [
      { text: 'ยกเลิก', kind: 'btn-ghost' },
      { text: okText, kind: 'btn-primary', onClick: function (close) {
        if (ta && ta.value.trim().length < 3) { UI.clear(err).appendChild(UI.alert('error', 'กรุณาระบุเหตุผลอย่างน้อย 3 ตัวอักษร')); return; }
        onOk(dt.value, ta ? ta.value.trim() : '').then(close).catch(function (x) { UI.clear(err).appendChild(UI.errorBox(x)); });
      } }]);
  }

  function extendClose() {
    var a = mon.asg;
    dtModal('เลื่อนเวลาปิดรอบ', 'นักเรียนที่ยังไม่เข้าสอบจะเข้าได้จนถึงเวลาใหม่ (เวลาทำข้อสอบของแต่ละคนไม่เปลี่ยน)',
      addMin(toInput(parse(a.closeAt)), 10), 'บันทึก', false, function (v) {
        return RLP.api.call('assign.update', { assignmentId: a.assignmentId, rev: a.rev, closeAt: v }).then(after('เลื่อนเวลาปิดแล้ว'));
      });
  }

  function reopen() {
    var a = mon.asg;
    dtModal('เปิดรอบต่อ', 'รอบที่ปิดแล้วจะเปิดให้เข้าสอบได้อีกจนถึงเวลาที่กำหนด', toInput(nowRounded(30)), 'เปิดรอบต่อ', true, function (v, reason) {
      return RLP.api.call('assign.reopen', { assignmentId: a.assignmentId, closeAt: v, reason: reason }).then(after('เปิดรอบต่อแล้ว'));
    });
  }

  function closeNow() {
    UI.askReason('ปิดรอบตอนนี้', 'นักเรียนที่ยังไม่เข้าสอบจะเข้าไม่ได้อีก บันทึกเหตุผลไว้ในประวัติ', 'ปิดรอบ').then(function (reason) {
      if (!reason) return;
      RLP.api.call('assign.close', { assignmentId: mon.id, reason: reason }).then(after('ปิดรอบแล้ว')).catch(function (x) { UI.toast(x.message, 'error'); });
    });
  }

  function cancelRound() {
    UI.askReason('ยกเลิกรอบสอบ', 'รอบที่ยกเลิกจะหายจากหน้านักเรียน ข้อมูลการสอบที่มีอยู่ยังเก็บไว้ครบ (ไม่ลบ) และนำกลับมาไม่ได้', 'ยกเลิกรอบ').then(function (reason) {
      if (!reason) return;
      RLP.api.call('assign.cancel', { assignmentId: mon.id, reason: reason }).then(after('ยกเลิกรอบแล้ว')).catch(function (x) { UI.toast(x.message, 'error'); });
    });
  }

  RLP.router.add('rounds', { render: renderList, perm: 'exam.assign', mode: 'read', staffOnly: true });
  RLP.router.add('round', { render: renderRound, perm: 'exam.assign', mode: 'read', staffOnly: true });
})();
