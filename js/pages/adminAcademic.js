/**
 * adminAcademic.js — ปีการศึกษา/ภาคเรียน, รายวิชา, ห้องเรียน (#admin-academic/<tab>)
 * รหัสวิชาตั้งที่นี่ (เปลี่ยนได้ทุกปีการศึกษา) — ไม่ได้ฝังในโค้ด
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h, U = RLP.util, S = RLP.session;

  function render(params) {
    var tab = params[0] || 'terms';
    var body = h('div', null, UI.loading());
    UI.mount(UI.pageHeader('ปีการศึกษา / รายวิชา / ห้องเรียน'),
      UI.tabs([{ key: 'terms', label: 'ภาคเรียน' }, { key: 'subjects', label: 'รายวิชา' }, { key: 'classes', label: 'ห้องเรียน' }],
        tab, function (k) { RLP.router.go('admin-academic/' + k); }),
      body);
    ({ terms: terms, subjects: subjects, classes: classes }[tab] || terms)(body);
  }

  /* ---------------- ภาคเรียน ---------------- */
  function terms(body) {
    RLP.api.call('admin.terms.list', {}).then(function (d) {
      var canWrite = S.can('settings.manage', 'write');
      UI.clear(body).appendChild(h('div', { class: 'card' },
        UI.pageHeader('ภาคเรียน', 'ภาคปัจจุบัน: ' + (d.currentTermId || 'ยังไม่ได้ตั้ง'),
          canWrite ? h('button', { class: 'btn btn-primary', type: 'button', text: '+ เพิ่ม/แก้ภาคเรียน', onclick: function () { termForm(null); } }) : null),
        UI.table([
          { label: 'ภาค', get: function (t) { return t.semester + '/' + t.academicYear; } },
          { label: 'เริ่ม', get: function (t) { return U.thaiDate(t.startDate); } },
          { label: 'สิ้นสุด', get: function (t) { return U.thaiDate(t.endDate); } },
          { label: 'สถานะ', get: function (t) {
            return t.isCurrent ? UI.badge('ภาคปัจจุบัน', 'ok') : (t.status === 'ACTIVE' ? UI.badge('ใช้งาน', 'gray') : UI.badge('ปิด', 'gray'));
          } },
          { label: '', get: function (t) {
            if (!canWrite) return '';
            return h('span', { class: 'row-actions' },
              h('button', { class: 'btn btn-small', type: 'button', text: 'แก้ไข', onclick: function () { termForm(t); } }),
              !t.isCurrent && t.status === 'ACTIVE' ? h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: 'ตั้งเป็นภาคปัจจุบัน',
                onclick: function () { setCurrent(t); } }) : null);
          } }
        ], d.items, 'ยังไม่มีภาคเรียน')));
    }).catch(function (err) { UI.clear(body).appendChild(UI.errorBox(err)); });
  }

  function termForm(t) {
    var year = h('input', { name: 'academicYear', type: 'number', min: 2500, max: 2700, value: t ? t.academicYear : 2569, disabled: !!t });
    var sem = UI.select('semester', [{ value: 1, label: '1' }, { value: 2, label: '2' }, { value: 3, label: '3 (ฤดูร้อน)' }], t ? t.semester : 1);
    if (t) sem.disabled = true;
    var start = h('input', { name: 'startDate', type: 'date', value: t ? t.startDate : '' });
    var end = h('input', { name: 'endDate', type: 'date', value: t ? t.endDate : '' });
    var form = h('form', { novalidate: true }, UI.field('ปีการศึกษา (พ.ศ.)', year), UI.field('ภาคเรียน', sem),
      UI.field('วันเปิดภาค', start), UI.field('วันปิดภาค', end));
    var msg = h('div');
    UI.modal(t ? 'แก้ไขภาคเรียน ' + t.semester + '/' + t.academicYear : 'เพิ่มภาคเรียน', [msg, form], [
      { text: 'ยกเลิก', kind: 'btn-ghost' },
      { text: 'บันทึก', kind: 'btn-primary', onClick: function (close) {
        var p = { academicYear: Number(year.value), semester: Number(sem.value) };
        if (start.value) p.startDate = start.value;
        if (end.value) p.endDate = end.value;
        UI.clear(msg);
        RLP.api.call('admin.terms.save', p).then(function () { close(); UI.toast('บันทึกแล้ว'); RLP.router.render(); })
          .catch(function (err) { msg.appendChild(UI.errorBox(err)); UI.showFieldErrors(form, err); });
      } }
    ]);
  }

  function setCurrent(t) {
    UI.askReason('ตั้ง ' + t.semester + '/' + t.academicYear + ' เป็นภาคปัจจุบัน',
      'กลุ่มเรียน รายชื่อ และตัวชี้วัดที่แสดงจะเปลี่ยนเป็นของภาคนี้ทั้งระบบ').then(function (reason) {
      if (!reason) return;
      RLP.api.call('admin.terms.setCurrent', { termId: t.termId, reason: reason }).then(function () {
        return RLP.app.refreshMe();
      }).then(function () { UI.toast('เปลี่ยนภาคปัจจุบันแล้ว'); RLP.router.render(); })
        .catch(function (err) { UI.toast(err.message, 'error'); });
    });
  }

  /* ---------------- รายวิชา ---------------- */
  function subjects(body) {
    RLP.api.call('admin.subjects.list', {}).then(function (d) {
      var canWrite = S.can('academic.manage', 'write');
      UI.clear(body).appendChild(h('div', { class: 'card' },
        UI.pageHeader('รายวิชา', 'รหัสวิชาเปลี่ยนได้ทุกปีการศึกษา',
          canWrite ? h('button', { class: 'btn btn-primary', type: 'button', text: '+ เพิ่มรายวิชา', onclick: function () { subjectForm(null); } }) : null),
        UI.table([
          { label: 'รหัสวิชา', class: 'mono', get: function (s) { return s.subjectCode; } },
          { label: 'ชื่อวิชา', get: function (s) { return s.nameTH + (s.nameEN ? ' (' + s.nameEN + ')' : ''); } },
          { label: 'ชั้น', get: function (s) { return s.gradeLevel; } },
          { label: 'หน่วยกิต', get: function (s) { return s.credits === null || s.credits === '' ? '-' : String(s.credits); } },
          { label: 'สถานะ', get: function (s) { return s.status === 'ACTIVE' ? UI.badge('ใช้งาน', 'ok') : UI.badge('ปิดใช้', 'gray'); } },
          { label: '', get: function (s) {
            return canWrite ? h('button', { class: 'btn btn-small', type: 'button', text: 'แก้ไข', onclick: function () { subjectForm(s); } }) : '';
          } }
        ], d.items, 'ยังไม่มีรายวิชา กด "เพิ่มรายวิชา"')));
    }).catch(function (err) { UI.clear(body).appendChild(UI.errorBox(err)); });
  }

  function subjectForm(s) {
    var f = {
      subjectCode: h('input', { name: 'subjectCode', maxlength: 20, value: s ? s.subjectCode : '', placeholder: 'เช่น ต30231' }),
      nameTH: h('input', { name: 'nameTH', maxlength: 100, value: s ? s.nameTH : '', placeholder: 'เช่น ภาษารัสเซีย 1' }),
      nameEN: h('input', { name: 'nameEN', maxlength: 100, value: s ? s.nameEN : '' }),
      gradeLevel: UI.select('gradeLevel', [{ value: '', label: '-' }, { value: 'ม.4', label: 'ม.4' }, { value: 'ม.5', label: 'ม.5' }, { value: 'ม.6', label: 'ม.6' }], s ? s.gradeLevel : ''),
      credits: h('input', { name: 'credits', type: 'number', min: 0, max: 10, step: '0.5', value: s && s.credits !== null ? s.credits : '' }),
      hoursPerWeek: h('input', { name: 'hoursPerWeek', type: 'number', min: 0, max: 20, value: s && s.hoursPerWeek !== null ? s.hoursPerWeek : '' }),
      status: UI.select('status', [{ value: 'ACTIVE', label: 'ใช้งาน' }, { value: 'DISABLED', label: 'ปิดใช้' }], s ? s.status : 'ACTIVE')
    };
    var form = h('form', { novalidate: true }, UI.field('รหัสวิชา', f.subjectCode), UI.field('ชื่อวิชา (ไทย)', f.nameTH),
      UI.field('ชื่อวิชา (อังกฤษ)', f.nameEN), UI.field('ระดับชั้น', f.gradeLevel), UI.field('หน่วยกิต', f.credits),
      UI.field('ชั่วโมง/สัปดาห์', f.hoursPerWeek), s ? UI.field('สถานะ', f.status) : null);
    var msg = h('div');
    UI.modal(s ? 'แก้ไขรายวิชา' : 'เพิ่มรายวิชา', [msg, form], [
      { text: 'ยกเลิก', kind: 'btn-ghost' },
      { text: 'บันทึก', kind: 'btn-primary', onClick: function (close) {
        var p = { subjectCode: f.subjectCode.value.trim(), nameTH: f.nameTH.value.trim(), nameEN: f.nameEN.value.trim(), gradeLevel: f.gradeLevel.value };
        if (f.credits.value !== '') p.credits = Number(f.credits.value);
        if (f.hoursPerWeek.value !== '') p.hoursPerWeek = Number(f.hoursPerWeek.value);
        if (s) { p.subjectId = s.subjectId; p.status = f.status.value; }
        UI.clear(msg);
        RLP.api.call('admin.subjects.save', p).then(function () { close(); UI.toast('บันทึกแล้ว'); RLP.router.render(); })
          .catch(function (err) { msg.appendChild(UI.errorBox(err)); UI.showFieldErrors(form, err); });
      } }
    ]);
  }

  /* ---------------- ห้องเรียน (สร้างอัตโนมัติตอนนำเข้านักเรียน) ---------------- */
  function classes(body) {
    RLP.api.call('admin.classes.list', {}).then(function (d) {
      var canWrite = S.can('academic.manage', 'write');
      UI.clear(body).appendChild(h('div', { class: 'card' },
        UI.pageHeader('ห้องเรียน (ห้องประจำชั้น)', 'ภาคเรียน ' + d.termId + ' · ระบบสร้างให้อัตโนมัติเมื่อนำเข้านักเรียน',
          canWrite ? h('button', { class: 'btn', type: 'button', text: '+ เพิ่มห้อง', onclick: function () { classForm(d.termId, null); } }) : null),
        UI.table([
          { label: 'ห้อง', get: function (c) { return c.displayName; } },
          { label: 'แผนการเรียน', get: function (c) { return c.program || '-'; } },
          { label: 'ครูประจำชั้น', get: function (c) { return c.homeroomTeacherName || '-'; } },
          { label: '', get: function (c) {
            return canWrite ? h('button', { class: 'btn btn-small', type: 'button', text: 'แก้ไข', onclick: function () { classForm(d.termId, c); } }) : '';
          } }
        ], d.items, 'ยังไม่มีห้องเรียนในภาคนี้')));
    }).catch(function (err) { UI.clear(body).appendChild(UI.errorBox(err)); });
  }

  function classForm(termId, c) {
    var grade = UI.select('gradeLevel', ['ม.1', 'ม.2', 'ม.3', 'ม.4', 'ม.5', 'ม.6'].map(function (g) { return { value: g, label: g }; }), c ? c.gradeLevel : 'ม.4');
    var room = h('input', { name: 'room', type: 'number', min: 1, max: 30, value: c ? c.room : '' });
    var program = h('input', { name: 'program', maxlength: 40, value: c ? c.program : '', placeholder: 'เช่น ศิลป์-ภาษา, วิทย์-คณิต' });
    var teacher = h('input', { name: 'homeroomTeacherName', maxlength: 80, value: c ? c.homeroomTeacherName : '' });
    var form = h('form', { novalidate: true }, UI.field('ระดับชั้น', grade), UI.field('ห้อง', room), UI.field('แผนการเรียน', program), UI.field('ครูประจำชั้น', teacher));
    var msg = h('div');
    UI.modal(c ? 'แก้ไขห้อง ' + c.displayName : 'เพิ่มห้องเรียน', [msg, form], [
      { text: 'ยกเลิก', kind: 'btn-ghost' },
      { text: 'บันทึก', kind: 'btn-primary', onClick: function (close) {
        var p = { termId: termId, gradeLevel: grade.value, room: Number(room.value), program: program.value.trim(), homeroomTeacherName: teacher.value.trim() };
        if (c) p.classId = c.classId;
        UI.clear(msg);
        RLP.api.call('admin.classes.save', p).then(function () { close(); UI.toast('บันทึกแล้ว'); RLP.router.render(); })
          .catch(function (err) { msg.appendChild(UI.errorBox(err)); UI.showFieldErrors(form, err); });
      } }
    ]);
  }

  RLP.router.add('admin-academic', { render: render, staffOnly: true, perm: 'academic.manage' });
})();
