/**
 * assign.js — แจกข้อสอบ / แก้รอบสอบ (Prompt 5)
 *   #assign/<examId>             สร้างรอบสอบใหม่จากข้อสอบที่เผยแพร่แล้ว
 *   #assign-edit/<assignmentId>  แก้รอบสอบ (หลังเปิดรอบแก้ได้เฉพาะ เวลาปิด / เพิ่มผู้สอบ / เวลาเพิ่มรายคน / รหัส)
 * หน้าแบบง่าย: เลือกกลุ่ม + เวลาเปิด-ปิด + เวลาทำ + รหัสเข้าสอบ
 * ตัวเลือกอื่นอยู่ใน "ตัวเลือกขั้นสูง" (ปิดไว้ก่อน)
 * การตรวจในหน้าเว็บเป็นแค่ความสะดวก Server ตรวจสิทธิ์ เวลา และเงื่อนไขทุกข้อซ้ำเสมอ
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h;
  var T = function () { return RLP.rounds; };

  var st = null; // { mode: 'new'|'edit', t: assign.targets, asg?: assignment, idemKey, els }

  function renderNew(params) {
    var examId = params[0] || '';
    UI.mount(UI.pageHeader('แจกข้อสอบ'), UI.loading());
    RLP.api.call('assign.targets', { examId: examId }).then(function (t) {
      st = { mode: 'new', t: t, asg: null, idemKey: RLP.api.newIdemKey() };
      draw();
    }).catch(fail);
  }

  function renderEdit(params) {
    var id = params[0] || '';
    UI.mount(UI.pageHeader('แก้ไขรอบสอบ'), UI.loading());
    RLP.api.call('assign.get', { assignmentId: id }).then(function (g) {
      var a = g.assignment;
      if (!a.canEdit) {
        UI.mount(UI.pageHeader('แก้ไขรอบสอบ'), UI.alert('error', 'คุณแก้รอบสอบนี้ไม่ได้'), back(a.assignmentId));
        return null;
      }
      return RLP.api.call('assign.targets', { examId: a.examId }).then(function (t) {
        st = { mode: 'edit', t: t, asg: a, idemKey: '' };
        draw();
      });
    }).catch(fail);
  }

  function fail(err) {
    UI.mount(UI.pageHeader('แจกข้อสอบ'), UI.errorBox(err), h('a', { class: 'btn', href: '#exams', text: '‹ กลับรายการข้อสอบ' }));
  }
  function back(id) {
    return h('p', null, h('a', { href: id ? '#round/' + encodeURIComponent(id) : '#exams', text: id ? '‹ กลับหน้ารอบสอบ' : '‹ กลับรายการข้อสอบ' }));
  }

  /* ---------------- ฟอร์ม ---------------- */

  function draw() {
    var t = st.t, a = st.asg, edit = st.mode === 'edit';
    var locked = edit && a.locked;
    var ex = t.exam;

    if (!edit && !t.canAssign) {
      UI.mount(UI.pageHeader('แจกข้อสอบ', ex.title),
        UI.alert('error', 'ข้อสอบนี้ยังไม่ได้เผยแพร่ — ต้องเผยแพร่ก่อนจึงจะแจกได้'),
        h('a', { class: 'btn btn-primary', href: '#exam/' + encodeURIComponent(ex.examId), text: 'ไปที่ข้อสอบเพื่อเผยแพร่' }));
      return;
    }

    var d = t.defaults;
    var tg = a ? a.targets : { groupIds: [], studentIds: [], gradeLevels: [], school: false };
    var openDefault = d.openAt && T().parse(d.openAt) > new Date() ? T().toInput(T().parse(d.openAt)) : T().toInput(T().nowRounded(5));
    var dur = a ? a.durationMin : d.durationMin;
    var closeDefault = d.closeAt && T().parse(d.closeAt) > T().parse(openDefault) ? T().toInput(T().parse(d.closeAt)) : T().addMin(openDefault, defaultWindow(dur));

    var E = st.els = {};
    // กลุ่มเรียน (ถ้ามีกลุ่มเดียวเลือกให้เลย)
    var autoOne = !edit && t.groups.length === 1;
    E.groups = t.groups.map(function (g) {
      var was = tg.groupIds.indexOf(g.groupId) >= 0;
      var cb = h('input', { type: 'checkbox', value: g.groupId, checked: was || autoOne, disabled: locked && was });
      return { g: g, cb: cb };
    });
    var groupBox = t.groups.length ? h('div', { class: 'check-list' }, E.groups.map(function (x) {
      return h('label', { class: 'check' }, x.cb, ' ' + x.g.groupName + ' ', h('span', { class: 'muted small', text: '(' + x.g.studentCount + ' คน)' }));
    })) : UI.alert('info', 'ยังไม่มีกลุ่มเรียนของรายวิชานี้ในภาคเรียนนี้ที่คุณแจกได้ — สร้างกลุ่มและนำเข้านักเรียนที่หน้า "กลุ่มเรียน" ก่อน');

    E.openAt = h('input', { type: 'datetime-local', name: 'openAt', value: a ? T().toInput(T().parse(a.openAt)) : openDefault, disabled: locked });
    E.closeAt = h('input', { type: 'datetime-local', name: 'closeAt', value: a ? T().toInput(T().parse(a.closeAt)) : closeDefault,
      disabled: edit && a.phase === 'CLOSED' });
    E.durationMin = h('input', { type: 'number', name: 'durationMin', min: 1, max: 600, inputmode: 'numeric', value: dur, disabled: locked });
    E.codeRequired = h('input', { type: 'checkbox', name: 'codeRequired', checked: a ? a.codeRequired : d.codeRequired });
    var quickClose = h('div', { class: 'row-actions' }, [30, 60, 120].map(function (n) {
      return h('button', { class: 'btn btn-small', type: 'button', text: 'ปิดหลังเปิด ' + (n < 60 ? n + ' นาที' : n / 60 + ' ชม.'),
        disabled: locked, onclick: function () { E.closeAt.value = T().addMin(E.openAt.value, Math.max(n, Number(E.durationMin.value) || 0)); } });
    }));

    var simple = h('div', { class: 'card' },
      h('h2', { text: '1. ใครสอบ' }), groupBox,
      h('div', { class: 'field-error', 'data-for': 'targets' }),
      h('h2', { text: '2. เมื่อไร' }),
      h('div', { class: 'grid-2' },
        UI.field('เปิดให้เข้าสอบ', E.openAt, locked ? 'รอบเปิดแล้ว เปลี่ยนเวลาเปิดไม่ได้' : null),
        UI.field('ปิดรับเข้าสอบ', E.closeAt, edit && a.phase === 'CLOSED' ? 'รอบปิดแล้ว ใช้ปุ่ม "เปิดรอบต่อ" ที่หน้ารอบสอบ' : null)),
      quickClose,
      UI.field('เวลาทำข้อสอบ (นาที)', E.durationMin, 'นักเรียนแต่ละคนได้เวลาเท่านี้นับจากที่เริ่ม แต่ไม่เกินเวลาปิดรอบ'),
      h('label', { class: 'check' }, E.codeRequired, ' ใช้รหัสเข้าสอบ 6 หลัก (ครูประกาศรหัสในห้องสอบ)'));

    var adv = advanced(locked);
    E.problems = h('div');
    E.save = h('button', { class: 'btn btn-primary', type: 'submit', text: edit ? 'บันทึกการแก้ไข' : 'แจกข้อสอบ' });
    var form = h('form', { novalidate: true, onsubmit: function (ev) { ev.preventDefault(); submit(); } },
      simple, adv, E.problems,
      h('div', { class: 'actions' }, E.save, h('a', { class: 'btn btn-ghost', href: edit ? '#round/' + encodeURIComponent(a.assignmentId) : '#exam/' + encodeURIComponent(ex.examId), text: 'ยกเลิก' })));
    E.form = form;

    var sub = ex.subjectCode + ' ' + ex.subjectName + ' · ' + RLP.exams.typeLabel(ex.examType) + ' · ใช้ Version ' + (a ? a.examVersion : ex.publishedVersion);
    UI.mount(
      UI.pageHeader(edit ? 'แก้ไขรอบสอบ: ' + a.title : 'แจกข้อสอบ: ' + ex.title, sub),
      locked ? UI.alert('info', 'รอบนี้เปิดแล้วหรือมีนักเรียนเข้าสอบแล้ว แก้ได้เฉพาะ: เลื่อนเวลาปิด, เพิ่มผู้สอบ, เวลาเพิ่มรายคน, รหัสเข้าสอบ') : null,
      !edit && ex.hasDraft ? UI.alert('info', 'ข้อสอบนี้มีร่างที่ยังไม่เผยแพร่ รอบสอบจะใช้ Version ' + ex.publishedVersion + ' ที่เผยแพร่แล้วเท่านั้น') : null,
      edit && a.examPublishedVersion > a.examVersion && !locked ? UI.alert('info', 'มีข้อสอบ Version ใหม่กว่า (v' + a.examPublishedVersion + ') เปลี่ยนได้ใน "ตัวเลือกขั้นสูง"') : null,
      form);
  }

  /** ช่วงเปิด-ปิดตั้งต้น = เวลาทำ + 15 นาที (อย่างน้อย 30 นาที) */
  function defaultWindow(dur) { return Math.max(30, (Number(dur) || 0) + 15); }

  /* ---------------- ตัวเลือกขั้นสูง ---------------- */

  function advanced(locked) {
    var t = st.t, a = st.asg, d = t.defaults, E = st.els, edit = st.mode === 'edit';
    var tg = a ? a.targets : { groupIds: [], studentIds: [], gradeLevels: [], school: false };
    var sets = edit ? a.sets : t.exam.sets;

    E.title = h('input', { type: 'text', name: 'title', maxlength: 150, value: a ? a.customTitle : '', placeholder: t.exam.title });
    E.lateLimitMin = h('input', { type: 'number', name: 'lateLimitMin', min: 0, max: 600, inputmode: 'numeric', value: a ? a.lateLimitMin : d.lateLimitMin });
    E.maxAttempts = h('input', { type: 'number', name: 'maxAttempts', min: 1, max: 10, inputmode: 'numeric', value: a ? a.maxAttempts : d.maxAttempts });
    E.codeTtlMin = UI.select('codeTtlMin', [{ value: '10', label: '10 นาที' }, { value: '30', label: '30 นาที' }, { value: '60', label: '60 นาที' },
      { value: '0', label: 'จนปิดรอบ' }], String(a ? a.codeTtlMin : d.codeTtlMin));
    E.note = h('textarea', { name: 'note', rows: 2, maxlength: 300, placeholder: 'บันทึกสำหรับครู (นักเรียนไม่เห็น)' });
    if (a) E.note.value = a.note || '';

    var parts = [
      UI.field('ชื่อรอบสอบ (ไม่ใส่ = ใช้ชื่อข้อสอบ)', E.title),
      h('div', { class: 'grid-2' },
        UI.field('เข้าสายได้ไม่เกิน (นาทีหลังเปิด, 0 = จนปิดรอบ)', E.lateLimitMin),
        UI.field('สอบได้กี่ครั้ง', E.maxAttempts)),
      UI.field('อายุรหัสเข้าสอบ', E.codeTtlMin, 'สร้างรหัสได้ที่หน้ารอบสอบเมื่อพร้อมให้นักเรียนเข้า')
    ];

    // ชุดข้อสอบ A/B/C
    if (sets && sets.length) {
      E.setMode = UI.select('setMode', [{ value: 'RANDOM', label: 'สุ่มชุดให้แต่ละคน' }, { value: 'FIXED', label: 'ทุกคนใช้ชุดเดียวกัน' }, { value: 'NONE', label: 'ไม่แบ่งชุด' }],
        a ? a.setMode : 'RANDOM');
      E.setLabel = UI.select('setLabel', sets.map(function (s) { return { value: s, label: 'ชุด ' + s }; }), a && a.setLabel ? a.setLabel : sets[0]);
      E.setMode.disabled = locked; E.setLabel.disabled = locked;
      var showLabel = function () { E.setLabel.parentNode.hidden = E.setMode.value !== 'FIXED'; };
      E.setMode.addEventListener('change', showLabel);
      parts.push(h('div', { class: 'grid-2' }, UI.field('ชุดข้อสอบ (' + sets.join('/') + ')', E.setMode), h('div', null, UI.field('ชุด', E.setLabel))));
      setTimeout(showLabel, 0);
    }
    if (edit && a.examPublishedVersion > a.examVersion && !locked) {
      E.useLatest = h('input', { type: 'checkbox', name: 'useLatestVersion' });
      parts.push(h('label', { class: 'check' }, E.useLatest, ' เปลี่ยนไปใช้ข้อสอบ Version ล่าสุด (v' + a.examPublishedVersion + ')'));
    }

    // นักเรียนรายคน (นอกจากกลุ่มที่เลือก)
    E.students = {};
    var search = h('input', { type: 'search', placeholder: 'ค้นหารหัส/ชื่อ', maxlength: 50, 'aria-label': 'ค้นหานักเรียน' });
    var list = h('div', { class: 'check-list scroll' });
    t.students.forEach(function (s) {
      var was = tg.studentIds.indexOf(s.userId) >= 0;
      var cb = h('input', { type: 'checkbox', value: s.userId, checked: was, disabled: locked && was });
      E.students[s.userId] = cb;
      list.appendChild(h('label', { class: 'check', 'data-q': (s.studentCode + ' ' + s.name + ' ' + s.groupName).toLowerCase() }, cb, ' ',
        h('span', { class: 'mono', text: s.studentCode }), ' ' + s.name + ' ', h('span', { class: 'muted small', text: s.groupName })));
    });
    search.addEventListener('input', function () {
      var q = search.value.trim().toLowerCase();
      Array.prototype.forEach.call(list.children, function (el) { el.hidden = q && el.getAttribute('data-q').indexOf(q) < 0; });
    });
    parts.push(h('h3', { text: 'นักเรียนรายคน' }),
      h('p', { class: 'hint', text: 'ใช้เมื่อต้องการให้นักเรียนบางคนสอบ (เช่น สอบชดเชย) โดยไม่เลือกทั้งกลุ่ม' }),
      t.students.length ? [search, list] : h('p', { class: 'muted', text: 'ไม่มีนักเรียนในกลุ่มที่คุณแจกได้' }));

    // เวลาเพิ่มรายคน
    E.extraRows = h('div', { class: 'extra-rows' });
    (a ? a.extraMin : []).forEach(function (x) { addExtraRow(x.studentId, x.min); });
    parts.push(h('h3', { text: 'เวลาเพิ่มรายคน' }),
      h('p', { class: 'hint', text: 'เช่น นักเรียนที่มีความต้องการพิเศษ เวลาเพิ่มนี้ขยายทั้งเวลาทำข้อสอบและเวลาปิดรอบของคนนั้น (สูงสุด 120 นาที)' }),
      E.extraRows,
      h('button', { class: 'btn btn-small', type: 'button', text: '+ เพิ่มนักเรียน', disabled: !t.students.length, onclick: function () { addExtraRow('', 10); } }));

    // ทั้งระดับชั้น / ทั้งโรงเรียน (Admin)
    if (t.canWide) {
      E.grades = t.gradeLevels.map(function (lv) {
        return { lv: lv, cb: h('input', { type: 'checkbox', value: lv, checked: tg.gradeLevels.indexOf(lv) >= 0, disabled: locked && tg.gradeLevels.indexOf(lv) >= 0 }) };
      });
      E.school = h('input', { type: 'checkbox', checked: !!tg.school, disabled: locked && tg.school });
      parts.push(h('h3', { text: 'ทั้งระดับชั้น / ทั้งโรงเรียน (ผู้ดูแลระบบ)' }),
        h('div', { class: 'check-list' }, E.grades.map(function (x) { return h('label', { class: 'check' }, x.cb, ' ทั้งระดับ ' + x.lv); }),
          h('label', { class: 'check' }, E.school, ' ทุกคนที่เรียนวิชานี้ในภาคเรียนนี้')));
    }
    parts.push(UI.field('หมายเหตุ', E.note));

    var open = edit && (a.customTitle || a.lateLimitMin || a.maxAttempts > 1 || a.extraMin.length || a.targets.studentIds.length ||
      a.targets.gradeLevels.length || a.targets.school || a.note);
    return h('details', { class: 'card advanced', open: !!open }, h('summary', { text: 'ตัวเลือกขั้นสูง' }), parts);
  }

  function addExtraRow(studentId, min) {
    var E = st.els;
    var sel = UI.select('extraStudent', [{ value: '', label: '— เลือกนักเรียน —' }].concat(st.t.students.map(function (s) {
      return { value: s.userId, label: s.studentCode + ' ' + s.name };
    })), studentId);
    sel.setAttribute('aria-label', 'นักเรียน');
    var n = h('input', { type: 'number', min: 1, max: 120, value: min, inputmode: 'numeric', 'aria-label': 'นาที', class: 'num-small' });
    var row = h('div', { class: 'extra-row' }, sel, n, h('span', { text: 'นาที' }),
      h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: 'ลบ', onclick: function () { row.parentNode.removeChild(row); } }));
    E.extraRows.appendChild(row);
  }

  /* ---------------- อ่านค่าและตรวจ ---------------- */

  function read() {
    var E = st.els;
    var v = {
      groupIds: E.groups.filter(function (x) { return x.cb.checked; }).map(function (x) { return x.g.groupId; }),
      studentIds: Object.keys(E.students).filter(function (id) { return E.students[id].checked; }),
      gradeLevels: E.grades ? E.grades.filter(function (x) { return x.cb.checked; }).map(function (x) { return x.lv; }) : [],
      school: E.school ? E.school.checked : false,
      openAt: E.openAt.value, closeAt: E.closeAt.value,
      durationMin: Number(E.durationMin.value),
      codeRequired: E.codeRequired.checked,
      title: E.title.value.trim(),
      lateLimitMin: Number(E.lateLimitMin.value) || 0,
      maxAttempts: Number(E.maxAttempts.value) || 1,
      codeTtlMin: Number(E.codeTtlMin.value),
      note: E.note.value.trim(),
      extraMin: []
    };
    var seen = {};
    Array.prototype.forEach.call(E.extraRows.children, function (row) {
      var id = row.querySelector('select').value, m = Number(row.querySelector('input').value);
      if (id && m > 0 && !seen[id]) { seen[id] = true; v.extraMin.push({ studentId: id, min: m }); }
    });
    if (E.setMode) { v.setMode = E.setMode.value; v.setLabel = v.setMode === 'FIXED' ? E.setLabel.value : ''; }
    return v;
  }

  /** ตรวจก่อนส่ง → รายการปัญหา [{ text, fixText, fix() }] (Server ตรวจซ้ำเสมอ) */
  function check(v) {
    var E = st.els, out = [], a = st.asg, locked = a && a.locked;
    var R = T();
    if (!v.groupIds.length && !v.studentIds.length && !v.gradeLevels.length && !v.school) {
      out.push({ text: 'ยังไม่ได้เลือกผู้สอบ', fixText: E.groups.length ? 'เลือกทุกกลุ่ม' : null,
        fix: function () { E.groups.forEach(function (x) { x.cb.checked = true; }); } });
    }
    if (!(v.durationMin >= 1 && v.durationMin <= 600)) {
      out.push({ text: 'เวลาทำข้อสอบต้องเป็น 1–600 นาที', fixText: 'ใช้ ' + st.t.defaults.durationMin + ' นาที',
        fix: function () { E.durationMin.value = st.t.defaults.durationMin; } });
    }
    var o = R.parse(v.openAt), c = R.parse(v.closeAt);
    var setTimes = function () {
      if (!locked && (!o || (!a && o < new Date()))) E.openAt.value = R.toInput(R.nowRounded(5));
      E.closeAt.value = R.addMin(E.openAt.value, defaultWindow(E.durationMin.value));
    };
    if (!o) out.push({ text: 'ยังไม่ได้ใส่เวลาเปิด', fixText: 'ใช้เวลาตอนนี้', fix: setTimes });
    else if (!c) out.push({ text: 'ยังไม่ได้ใส่เวลาปิด', fixText: 'ตั้งเวลาปิดให้', fix: setTimes });
    else if (c <= o) out.push({ text: 'เวลาปิดต้องหลังเวลาเปิด', fixText: 'ตั้งเวลาปิดให้', fix: setTimes });
    else if ((c - o) / 60000 < v.durationMin) {
      out.push({ text: 'ช่วงเปิด–ปิดสั้นกว่าเวลาทำข้อสอบ (' + v.durationMin + ' นาที)', fixText: 'เลื่อนเวลาปิดออกไป', fix: setTimes });
    } else if (c <= new Date() && (!a || a.phase !== 'CLOSED')) {
      out.push({ text: 'เวลาปิดผ่านไปแล้ว', fixText: locked ? 'ปิดอีก 30 นาที' : 'เริ่มตอนนี้', fix: function () {
        if (locked) E.closeAt.value = R.toInput(R.nowRounded(30)); else { E.openAt.value = ''; o = null; setTimes(); }
      } });
    } else if ((c - o) > 60 * 86400000) {
      out.push({ text: 'เปิดรอบได้ไม่เกิน 60 วัน', fixText: 'ตั้งเวลาปิดให้', fix: setTimes });
    }
    return out;
  }

  function showProblems(list) {
    var box = UI.clear(st.els.problems);
    if (!list.length) return;
    var errs = list.filter(function (p) { return !p.warn; });
    box.appendChild(h('div', { class: 'alert ' + (errs.length ? 'alert-error' : 'alert-info') },
      h('strong', { text: errs.length ? 'ยังบันทึกไม่ได้:' : 'โปรดทราบ:' }),
      h('ul', null, list.map(function (p) {
        return h('li', null, p.text, ' ', p.fixText ? h('button', { class: 'btn btn-small', type: 'button', text: p.fixText,
          onclick: function () { p.fix(); showProblems(check(read()).filter(function (x) { return !x.warn; })); } }) : null);
      }))));
    box.scrollIntoView({ block: 'nearest' });
  }

  /* ---------------- บันทึก ---------------- */

  function submit() {
    var v = read();
    var problems = check(v);
    var errs = problems.filter(function (p) { return !p.warn; });
    if (errs.length) { showProblems(problems); return; }
    showProblems([]);
    UI.showFieldErrors(st.els.form, { fields: {} });
    var p = st.mode === 'new' ? payloadNew(v) : payloadEdit(v);
    if (!p) { UI.toast('ไม่มีอะไรเปลี่ยน'); RLP.router.go('round/' + st.asg.assignmentId); return; }
    var call = st.mode === 'new' ? RLP.api.call('assign.create', p, { idemKey: st.idemKey }) : RLP.api.call('assign.update', p);
    UI.busy(st.els.save, call.then(function (r) {
      var id = r.assignment.assignmentId;
      var msg = st.mode === 'new' ? 'แจกข้อสอบแล้ว — นักเรียนจะเห็นในหน้า "แบบทดสอบของฉัน"' : 'บันทึกการแก้ไขแล้ว';
      if (r.assignment.codeRequired && st.mode === 'new') msg += ' · รหัสเข้าสอบอยู่ด้านบนสุดของหน้านี้ (หรือดูได้จากปุ่ม 🔑 ในหน้า "ข้อสอบ")';
      RLP.router.go('round/' + id, msg);
    }).catch(function (x) {
      UI.showFieldErrors(st.els.form, x);
      UI.clear(st.els.problems).appendChild(UI.errorBox(x));
      st.els.problems.scrollIntoView({ block: 'nearest' });
    }), 'กำลังบันทึก…');
  }

  function payloadNew(v) {
    var p = { examId: st.t.exam.examId, openAt: v.openAt, closeAt: v.closeAt, durationMin: v.durationMin, codeRequired: v.codeRequired,
      lateLimitMin: v.lateLimitMin, maxAttempts: v.maxAttempts, codeTtlMin: v.codeTtlMin };
    ['groupIds', 'studentIds', 'gradeLevels'].forEach(function (k) { if (v[k].length) p[k] = v[k]; });
    if (v.school) p.school = true;
    if (v.title) p.title = v.title;
    if (v.note) p.note = v.note;
    if (v.extraMin.length) p.extraMin = v.extraMin;
    if (v.setMode) { p.setMode = v.setMode; if (v.setLabel) p.setLabel = v.setLabel; }
    return p;
  }

  /** ส่งเฉพาะช่องที่เปลี่ยน (ช่องที่ล็อกไม่ส่ง) */
  function payloadEdit(v) {
    var a = st.asg, R = T(), p = { assignmentId: a.assignmentId, rev: a.rev }, n = 0;
    var put = function (k, val) { p[k] = val; n++; };
    var same = function (x, y) { return JSON.stringify((x || []).slice().sort()) === JSON.stringify((y || []).slice().sort()); };
    var tg = a.targets;
    if (!same(v.groupIds, tg.groupIds) || !same(v.studentIds, tg.studentIds) || !same(v.gradeLevels, tg.gradeLevels) || v.school !== !!tg.school) {
      put('groupIds', v.groupIds); put('studentIds', v.studentIds); put('gradeLevels', v.gradeLevels); put('school', v.school);
    }
    if (!a.locked && v.openAt !== R.toInput(R.parse(a.openAt))) put('openAt', v.openAt);
    if (a.phase !== 'CLOSED' && v.closeAt !== R.toInput(R.parse(a.closeAt))) put('closeAt', v.closeAt);
    if (v.durationMin !== a.durationMin) put('durationMin', v.durationMin);
    if (v.codeRequired !== a.codeRequired) put('codeRequired', v.codeRequired);
    if (v.title !== (a.customTitle || '')) put('title', v.title);
    if (v.lateLimitMin !== a.lateLimitMin) put('lateLimitMin', v.lateLimitMin);
    if (v.maxAttempts !== a.maxAttempts) put('maxAttempts', v.maxAttempts);
    if (v.codeTtlMin !== a.codeTtlMin) put('codeTtlMin', v.codeTtlMin);
    if (v.note !== (a.note || '')) put('note', v.note);
    var oldExtra = {}; a.extraMin.forEach(function (x) { oldExtra[x.studentId] = x.min; });
    var newExtra = {}; v.extraMin.forEach(function (x) { newExtra[x.studentId] = x.min; });
    if (JSON.stringify(oldExtra, Object.keys(oldExtra).sort()) !== JSON.stringify(newExtra, Object.keys(newExtra).sort())) put('extraMin', v.extraMin);
    if (v.setMode && (v.setMode !== a.setMode || (v.setMode === 'FIXED' && v.setLabel !== a.setLabel))) { put('setMode', v.setMode); p.setLabel = v.setLabel; }
    if (st.els.useLatest && st.els.useLatest.checked) put('useLatestVersion', true);
    return n ? p : null;
  }

  RLP.router.add('assign', { render: renderNew, perm: 'exam.assign', mode: 'write', staffOnly: true });
  RLP.router.add('assign-edit', { render: renderEdit, perm: 'exam.assign', mode: 'write', staffOnly: true });
})();
