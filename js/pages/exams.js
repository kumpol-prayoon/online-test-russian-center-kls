/**
 * exams.js — รายการข้อสอบ (#exams)
 * - กรองตามรายวิชา/สถานะ/ประเภท, สร้างข้อสอบใหม่ (จากประเภทหรือแม่แบบ), สำเนา, เก็บเข้าคลัง/นำกลับ
 * - สถานะที่เก็บมีแค่ ร่าง / เผยแพร่แล้ว / เก็บเข้าคลัง — "กำลังสอบ/ปิดแล้ว" มาจากรอบสอบ (Prompt 5)
 * - การซ่อนปุ่มตามสิทธิ์เป็นแค่ความสะดวก Server ตรวจสิทธิ์ทุกคำขอเสมอ
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h;

  /** ประเภทการสอบ: [ค่า, ชื่อ, ระดับความเข้มงวด] (ตรงกับ CONFIG.EXAM.TYPE_LEVEL ของ Backend) */
  var TYPES = [
    ['PRE', 'ก่อนเรียน', 'LOW'], ['DURING', 'ระหว่างเรียน', 'LOW'], ['POST', 'หลังเรียน', 'LOW'], ['SKILL', 'ฝึกทักษะ', 'LOW'],
    ['OBJECTIVE', 'วัดตามตัวชี้วัด', 'MEDIUM'], ['RETEST', 'สอบแก้ตัว', 'MEDIUM'], ['REMEDIAL', 'ซ่อมเสริม', 'MEDIUM'],
    ['MIDTERM', 'กลางภาค', 'HIGH'], ['FINAL', 'ปลายภาค', 'HIGH'], ['MAKEUP', 'สอบชดเชย', 'HIGH']
  ];
  var LEVEL_LABEL = { LOW: 'ผ่อนคลาย', MEDIUM: 'ปานกลาง', HIGH: 'เข้มงวด' };
  var STATUS = [['DRAFT', 'ร่าง', 'gray'], ['PUBLISHED', 'เผยแพร่แล้ว', 'ok'], ['ARCHIVED', 'เก็บเข้าคลัง', 'error']];

  function label(list, v) {
    for (var i = 0; i < list.length; i++) if (list[i][0] === v) return list[i][1];
    return v || '-';
  }
  function statusBadge(e) {
    for (var i = 0; i < STATUS.length; i++) {
      if (STATUS[i][0] === e.status) {
        var b = [UI.badge(STATUS[i][1], STATUS[i][2])];
        if (e.status === 'PUBLISHED' && e.hasDraft) b.push(' ', UI.badge('มีร่าง v' + e.currentVersion, 'warn'));
        return h('span', null, b);
      }
    }
    return UI.badge(e.status || '-', 'gray');
  }

  RLP.exams = { TYPES: TYPES, LEVEL_LABEL: LEVEL_LABEL, typeLabel: function (v) { return label(TYPES, v); },
    typeLevel: function (v) { for (var i = 0; i < TYPES.length; i++) if (TYPES[i][0] === v) return TYPES[i][2]; return 'LOW'; },
    statusBadge: statusBadge };

  function filters() {
    RLP.state.examFilters = RLP.state.examFilters || { status: '' };
    return RLP.state.examFilters;
  }

  function render() {
    UI.mount(UI.pageHeader('ข้อสอบ'), UI.loading());
    load();
  }

  function load() {
    var f = filters();
    var payload = {};
    ['subjectId', 'status', 'examType', 'q'].forEach(function (k) { if (f[k]) payload[k] = f[k]; });
    RLP.api.call('exams.list', payload).then(draw).catch(function (err) {
      UI.mount(UI.pageHeader('ข้อสอบ'), UI.errorBox(err));
    });
  }

  function draw(d) {
    var f = filters();
    var flash = RLP.router.takeFlash();
    var canCreate = d.subjects.some(function (s) { return s.canEdit; });
    var sel = function (key, list, emptyLabel) {
      var s = UI.select(key, [{ value: '', label: emptyLabel }].concat(list.map(function (x) { return { value: x[0], label: x[1] }; })), f[key] || '');
      s.setAttribute('aria-label', emptyLabel);
      s.addEventListener('change', function () { f[key] = s.value; load(); });
      return s;
    };
    var search = h('input', { type: 'search', placeholder: 'ค้นหาชื่อข้อสอบ', value: f.q || '', maxlength: 100, 'aria-label': 'ค้นหา' });
    search.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); f.q = search.value.trim(); load(); } });
    var bar = h('div', { class: 'filters' }, search,
      sel('subjectId', d.subjects.map(function (s) { return [s.subjectId, s.subjectCode + ' ' + s.nameTH]; }), 'ทุกรายวิชา'),
      sel('status', STATUS.map(function (s) { return [s[0], s[1]]; }), 'ทุกสถานะ'),
      sel('examType', TYPES.map(function (t) { return [t[0], t[1]]; }), 'ทุกประเภท'));

    // "ทุกสถานะ" ไม่แสดงชุดที่เก็บเข้าคลัง (เลือกสถานะ "เก็บเข้าคลัง" เพื่อดู)
    var shown = f.status ? d.items : d.items.filter(function (e) { return e.status !== 'ARCHIVED'; });
    var hidden = d.items.length - shown.length;
    var cols = [
      { label: 'ข้อสอบ', get: function (e) {
        return h('div', null, h('a', { href: '#exam/' + encodeURIComponent(e.examId), text: e.title }),
          h('div', { class: 'small muted', text: e.subjectCode + ' · ' + label(TYPES, e.examType) }));
      } },
      { label: 'ข้อ / คะแนน', get: function (e) {
        var t = e.workingItemCount + ' ข้อ · ' + e.workingScore + '/' + e.fullScore;
        return e.scoreMismatch ? h('span', { class: 'text-error', text: '⚠ ' + t }) : t;
      } },
      { label: 'เวลา', get: function (e) { return e.durationMin + ' นาที'; } },
      { label: 'สถานะ', get: function (e) {
        var r = { OPEN: ['กำลังสอบ', 'info'], UPCOMING: ['มีรอบรอเปิด', 'info'], CLOSED: ['ปิดรอบแล้ว', 'gray'] }[e.roundState];
        return h('span', null, statusBadge(e), r ? [' ', h('a', { href: '#rounds', class: 'badge badge-' + r[1], text: r[0] + (e.roundCount > 1 ? ' (' + e.roundCount + ' รอบ)' : '') })] : null);
      } },
      { label: 'แก้ล่าสุด', get: function (e) {
        return h('span', { class: 'small', text: RLP.util.thaiDateTime(e.updatedAt) },
          e.updatedByName ? h('div', { class: 'small muted', text: e.updatedByName }) : null);
      } },
      { label: '', get: function (e) { return rowActions(e); } }
    ];

    UI.mount(
      UI.pageHeader('ข้อสอบ', 'สร้างข้อสอบ → เลือกข้อจากคลัง → ตรวจ → ดูตัวอย่าง → เผยแพร่',
        canCreate ? h('button', { class: 'btn btn-primary', type: 'button', text: '+ สร้างข้อสอบ', onclick: function () { openCreate(d); } }) : null),
      flash ? UI.alert('ok', flash) : null,
      h('div', { class: 'card' }, bar),
      h('div', { class: 'card' }, UI.table(cols, shown,
        canCreate ? 'ยังไม่มีข้อสอบ — กด "+ สร้างข้อสอบ"' : 'ยังไม่มีข้อสอบในรายวิชาที่คุณดูได้'),
        hidden ? h('p', { class: 'small muted' }, 'ซ่อนข้อสอบที่เก็บเข้าคลังไว้ ' + hidden + ' ชุด · ',
          h('a', { href: '#exams', text: 'แสดง', onclick: function (ev) { ev.preventDefault(); f.status = 'ARCHIVED'; load(); } })) : null),
      d.subjects.length ? null : UI.alert('info', 'ครูเห็นเฉพาะรายวิชาที่ตนสอนในภาคเรียนปัจจุบัน'));
  }

  function rowActions(e) {
    var b = [h('a', { class: 'btn btn-small', href: '#exam/' + encodeURIComponent(e.examId), text: e.canEdit && e.status !== 'ARCHIVED' ? 'เปิด/แก้ไข' : 'เปิด' })];
    // ปุ่มรหัสเข้าสอบ: พาไปหน้ารอบสอบที่กำลังสอบ/ใกล้เปิดที่สุด ซึ่งมีรหัสตัวใหญ่ให้ประกาศ
    var ids = e.activeRoundIds || [];
    if (ids.length && RLP.session.can('exam.assign', 'read')) {
      b.push(h('a', { class: 'btn btn-small btn-key', href: '#round/' + encodeURIComponent(ids[0]),
        title: 'ดู/สร้างรหัสเข้าสอบของรอบ' + (e.roundState === 'OPEN' ? 'ที่กำลังสอบ' : 'ที่ใกล้เปิดที่สุด'),
        text: '🔑 รหัสเข้าสอบ' + (ids.length > 1 ? ' (' + ids.length + ' รอบ)' : '') }));
    }
    if (e.status === 'PUBLISHED' && RLP.session.can('exam.assign', 'write')) {
      b.push(h('a', { class: 'btn btn-small btn-primary', href: '#assign/' + encodeURIComponent(e.examId), text: 'แจก' }));
    }
    if (e.canEdit) {
      b.push(h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: 'สำเนา', onclick: function () { copyExam(e); } }));
      if (e.status === 'ARCHIVED') {
        b.push(h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: 'นำกลับ', onclick: function () { setStatus(e, 'RESTORE'); } }));
      } else if (e.canDelete) {
        // ไม่เคยแจก → ลบได้ (ซ่อนถาวร ข้อมูลยังเก็บไว้ใน Sheet + ประวัติการแก้ไข)
        b.push(h('button', { class: 'btn btn-small btn-ghost btn-danger', type: 'button', text: 'ลบ', onclick: function () { deleteExam(e); } }));
      } else if (!(e.activeRoundIds || []).length) {
        // เคยแจกแล้ว → ลบไม่ได้ (รักษาประวัติการสอบ) ให้เก็บเข้าคลังแทน
        b.push(h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: 'เก็บเข้าคลัง',
          title: 'ข้อสอบที่เคยแจกแล้วลบไม่ได้ เก็บเข้าคลังเพื่อซ่อนจากรายการ (นำกลับได้)', onclick: function () { setStatus(e, 'ARCHIVED'); } }));
      }
    }
    return h('span', { class: 'row-actions' }, b);
  }

  function copyExam(e) {
    var title = h('input', { type: 'text', name: 'title', maxlength: 150, value: ('สำเนา ' + e.title).substring(0, 150) });
    var err = h('div');
    UI.modal('สำเนาข้อสอบ', [UI.field('ชื่อข้อสอบใหม่', title), h('p', { class: 'muted', text: 'สำเนาเป็นร่างใหม่ ใช้ข้อและค่าตั้งของฉบับล่าสุด' }), err], [
      { text: 'ยกเลิก', kind: 'btn-ghost' },
      { text: 'สำเนา', kind: 'btn-primary', onClick: function (close) {
        RLP.api.call('exams.copy', { examId: e.examId, title: title.value.trim() }, { idemKey: RLP.api.newIdemKey() }).then(function (d) {
          close(); RLP.router.go('exam/' + d.examId, 'สำเนาข้อสอบแล้ว');
        }).catch(function (x) { UI.clear(err).appendChild(UI.errorBox(x)); });
      } }]);
  }

  function deleteExam(e) {
    UI.askReason('ลบข้อสอบ "' + e.title + '"', 'ข้อสอบนี้ยังไม่เคยแจก ลบแล้วจะหายจากทุกหน้าและนำกลับจากหน้าเว็บไม่ได้ (ระบบยังเก็บข้อมูลและเหตุผลไว้ในประวัติการแก้ไข) · ข้อในคลังข้อสอบไม่ถูกลบ', 'ลบข้อสอบ').then(function (reason) {
      if (!reason) return;
      RLP.api.call('exams.delete', { examId: e.examId, reason: reason }).then(function () {
        UI.toast('ลบข้อสอบแล้ว'); load();
      }).catch(function (x) { UI.toast(x.message, 'error'); });
    });
  }

  function setStatus(e, status, after) {
    UI.askReason(status === 'ARCHIVED' ? 'เก็บข้อสอบเข้าคลัง' : 'นำข้อสอบกลับมาใช้', 'บันทึกเหตุผลไว้ในประวัติการแก้ไข').then(function (reason) {
      if (!reason) return;
      RLP.api.call('exams.setStatus', { examId: e.examId, status: status, reason: reason }).then(function () {
        UI.toast(status === 'ARCHIVED' ? 'เก็บเข้าคลังแล้ว' : 'นำกลับมาแล้ว');
        (after || load)();
      }).catch(function (x) { UI.toast(x.message, 'error'); });
    });
  }
  RLP.exams.setStatus = setStatus;

  /* ---------------- สร้างข้อสอบ ---------------- */

  function openCreate(d) {
    var subjects = d.subjects.filter(function (s) { return s.canEdit; });
    var f = filters();
    // วิชาตั้งต้น: วิชาที่กรองอยู่ → วิชาที่เปิดในคลังข้อสอบล่าสุด → วิชาแรก
    var has = function (id) { return id && subjects.some(function (s) { return s.subjectId === id; }); };
    var subj = UI.select('subjectId', subjects.map(function (s) { return { value: s.subjectId, label: s.subjectCode + ' ' + s.nameTH }; }),
      has(f.subjectId) ? f.subjectId : has(RLP.state.qbankSubject) ? RLP.state.qbankSubject : subjects[0].subjectId);
    var type = UI.select('examType', TYPES.map(function (t) { return { value: t[0], label: t[1] + ' (' + LEVEL_LABEL[t[2]] + ')' }; }), 'POST');
    var title = h('input', { type: 'text', name: 'title', maxlength: 150, required: true, placeholder: 'เช่น แบบทดสอบหลังเรียน หน่วยที่ 1' });
    var tpl = UI.select('templateId', [{ value: '', label: 'ไม่ใช้แม่แบบ (ค่าตั้งตามประเภท)' }], '');
    var note = h('div', { class: 'hint' });
    var showNote = function () {
      var lv = RLP.exams.typeLevel(type.value);
      note.textContent = lv === 'LOW' ? 'ค่าตั้งเริ่มต้น: แสดงทุกข้อ ย้อนกลับได้ ไม่ใช้รหัสเข้าสอบ เห็นคะแนนทันที' :
        lv === 'MEDIUM' ? 'ค่าตั้งเริ่มต้น: แสดงทีละตอน ใช้รหัสเข้าสอบ เห็นคะแนนหลังปิดรอบ' :
          'ค่าตั้งเริ่มต้น: แสดงทีละข้อ ย้อนกลับไม่ได้ ใช้รหัสเข้าสอบ ออกนอกหน้าเกินกำหนด = ล็อกรอครูปลด (ไม่ส่งอัตโนมัติ)';
      if (type.value === 'PRE' || type.value === 'DURING') note.textContent += ' · ไม่นับคะแนน (ใช้ข้อ "สอบทางการ" ไม่ได้)';
    };
    type.addEventListener('change', showNote);
    showNote();
    RLP.api.call('exams.templates.list', {}).then(function (t) {
      t.items.filter(function (x) { return x.status === 'ACTIVE'; }).forEach(function (x) {
        tpl.appendChild(h('option', { value: x.templateId, text: x.name + ' · ' + label(TYPES, x.examType) + (x.subjectCode ? ' · ' + x.subjectCode : '') }));
      });
    }).catch(function () { /* ไม่มีแม่แบบก็สร้างได้ */ });
    var form = h('form', { novalidate: true }, UI.field('รายวิชา', subj, 'ข้อสอบใช้ได้เฉพาะข้อในคลังของรายวิชานี้ เปลี่ยนวิชาภายหลังไม่ได้'), UI.field('ประเภทการสอบ', type), note,
      UI.field('ชื่อข้อสอบ', title), UI.field('แม่แบบ', tpl, 'แม่แบบจากรายวิชาอื่นจะคัดลอกเฉพาะค่าตั้งและกฎสุ่ม (ไม่คัดลอกข้อที่เลือกเอง)'));
    var err = h('div');
    UI.modal('สร้างข้อสอบ', [form, err], [
      { text: 'ยกเลิก', kind: 'btn-ghost' },
      { text: 'สร้าง', kind: 'btn-primary', onClick: function (close) {
        var p = { subjectId: subj.value, examType: type.value, title: title.value.trim() };
        if (tpl.value) p.templateId = tpl.value;
        if (!p.title) { UI.showFieldErrors(form, { fields: { title: 'กรุณากรอกชื่อข้อสอบ' } }); return; }
        RLP.api.call('exams.create', p, { idemKey: RLP.api.newIdemKey() }).then(function (r) {
          close();
          RLP.router.go('exam/' + r.examId, ['สร้างข้อสอบแล้ว ขั้นต่อไป: เลือกข้อจากคลังในแท็บ "ข้อสอบ"'].concat(r.notes || []).join(' · '));
        }).catch(function (x) { UI.showFieldErrors(form, x); UI.clear(err).appendChild(UI.errorBox(x)); });
      } }]);
  }

  RLP.router.add('exams', { render: render, perm: 'qbank.view', mode: 'read', staffOnly: true });
})();
