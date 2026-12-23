/**
 * groups.js — กลุ่มเรียน (วิชาเลือก) และรายชื่อนักเรียนในกลุ่ม
 *  #groups            รายการกลุ่ม (ครูเห็นเฉพาะกลุ่มที่ตนสอน — Server กรองให้)
 *  #group/<groupId>   รายชื่อนักเรียน, นำเข้า, รีเซ็ตรหัสผ่าน, ถอนออกจากกลุ่ม
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h, S = RLP.session;

  /* ======================= รายการกลุ่ม ======================= */

  function renderList() {
    UI.mount(UI.pageHeader('กลุ่มเรียน'), UI.loading());
    RLP.api.call('academic.groups.list', {}).then(function (d) {
      var canEdit = S.can('academic.manage', 'write');
      var cards = d.items.map(function (g) {
        return h('a', { class: 'tile', href: '#group/' + encodeURIComponent(g.groupId) },
          h('strong', { text: g.groupName }),
          h('span', { text: (g.subjectCode ? g.subjectCode + ' ' : '') + g.subjectName }),
          h('span', { class: 'muted', text: 'นักเรียน ' + g.studentCount + ' คน · ครู: ' +
            (g.teachers.map(function (t) { return t.name; }).join(', ') || '-') }),
          g.status !== 'ACTIVE' ? UI.badge('ปิดใช้', 'gray') : null);
      });
      UI.mount(
        UI.pageHeader('กลุ่มเรียน', 'ภาคเรียน ' + (d.termId || '-'),
          canEdit ? h('button', { class: 'btn btn-primary', type: 'button', text: '+ สร้างกลุ่มเรียน',
            onclick: function () { openGroupForm(d.termId); } }) : null),
        d.items.length ? h('div', { class: 'tiles' }, cards)
          : UI.alert('info', canEdit ? 'ยังไม่มีกลุ่มเรียน กด "สร้างกลุ่มเรียน" (ต้องสร้างรายวิชาก่อนที่เมนู ปีการศึกษา/วิชา)'
            : 'ยังไม่มีกลุ่มเรียนที่คุณสอน กรุณาให้ผู้ดูแลระบบมอบหมายกลุ่มให้'));
    }).catch(function (err) { UI.mount(UI.pageHeader('กลุ่มเรียน'), UI.errorBox(err)); });
  }

  /** ฟอร์มสร้าง/แก้กลุ่ม (ผู้มีสิทธิ์จัดการโครงสร้าง) */
  function openGroupForm(termId, group) {
    RLP.api.call('admin.subjects.list', {}).then(function (d) {
      var subjects = d.items.filter(function (s) { return s.status === 'ACTIVE'; });
      if (!subjects.length) { UI.toast('ยังไม่มีรายวิชา กรุณาเพิ่มที่เมนู ปีการศึกษา/วิชา ก่อน', 'error'); return; }
      var subj = UI.select('subjectId', subjects.map(function (s) {
        return { value: s.subjectId, label: s.subjectCode + ' ' + s.nameTH };
      }), group && group.subjectId);
      var name = h('input', { name: 'groupName', maxlength: 80, value: group ? group.groupName : '', placeholder: 'เช่น รัสเซีย ม.4 กลุ่ม 1' });
      var grade = UI.select('gradeLevel', [{ value: '', label: '(ตามรายวิชา)' }, { value: 'ม.4', label: 'ม.4' },
        { value: 'ม.5', label: 'ม.5' }, { value: 'ม.6', label: 'ม.6' }], group && group.gradeLevel);
      var form = h('form', { novalidate: true }, UI.field('รายวิชา', subj), UI.field('ชื่อกลุ่มเรียน', name), UI.field('ระดับชั้น', grade));
      var msg = h('div');
      UI.modal(group ? 'แก้ไขกลุ่มเรียน' : 'สร้างกลุ่มเรียน', [msg, form], [
        { text: 'ยกเลิก', kind: 'btn-ghost' },
        { text: 'บันทึก', kind: 'btn-primary', onClick: function (close) {
          var p = { termId: termId, subjectId: subj.value, groupName: name.value.trim(), gradeLevel: grade.value };
          if (group) p.groupId = group.groupId;
          UI.clear(msg);
          RLP.api.call('academic.groups.save', p).then(function () {
            close(); UI.toast('บันทึกกลุ่มเรียนแล้ว'); RLP.router.render();
          }).catch(function (err) { msg.appendChild(UI.errorBox(err)); UI.showFieldErrors(form, err); });
        } }
      ]);
    }).catch(function (err) { UI.toast(err.message, 'error'); });
  }

  /* ======================= รายละเอียดกลุ่ม ======================= */

  function renderDetail(params) {
    var groupId = params[0];
    UI.mount(UI.pageHeader('กลุ่มเรียน'), UI.loading());
    Promise.all([
      RLP.api.call('academic.enroll.list', { groupId: groupId }),
      RLP.api.call('academic.groups.list', {})
    ]).then(function (res) {
      var d = res[0];
      var g = res[1].items.filter(function (x) { return x.groupId === groupId; })[0] || d.group;
      var selected = {};
      var canImport = S.can('student.import', 'write');
      var canReset = S.can('student.resetPassword', 'write');
      var canStructure = S.can('academic.manage', 'write');

      var cols = [];
      if (canReset) cols.push({ label: '', class: 'w-check', get: function (r) {
        return h('input', { type: 'checkbox', 'aria-label': 'เลือก ' + r.studentCode, disabled: r.status !== 'ACTIVE',
          onchange: function (e) { if (e.target.checked) selected[r.studentUserId] = r; else delete selected[r.studentUserId]; } });
      } });
      cols.push({ label: 'ห้อง', get: function (r) { return r.classDisplay; } });
      cols.push({ label: 'เลขที่', get: function (r) { return r.classNo === null ? '' : String(r.classNo); } });
      cols.push({ label: 'รหัสนักเรียน', class: 'mono', get: function (r) { return r.studentCode; } });
      cols.push({ label: 'ชื่อ-นามสกุล', get: function (r) { return RLP.util.fullName(r); } });
      cols.push({ label: 'สถานะ', get: function (r) {
        if (r.status !== 'ACTIVE') return UI.badge('ปิดบัญชี', 'gray');
        if (r.neverLoggedIn) return UI.badge('ยังไม่เคยเข้า', 'warn');
        if (r.mustChangePassword) return UI.badge('ยังไม่ตั้งรหัสใหม่', 'warn');
        return UI.badge('ใช้งานได้', 'ok');
      } });
      if (canImport) cols.push({ label: '', get: function (r) {
        return h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: 'ถอนออก', onclick: function () { withdraw(groupId, r); } });
      } });

      var actions = [];
      if (canImport) actions.push(h('a', { class: 'btn btn-primary', href: '#import/' + encodeURIComponent(groupId), text: 'นำเข้านักเรียน' }));
      if (canReset) actions.push(h('button', { class: 'btn', type: 'button', text: 'รีเซ็ตรหัสผ่านที่เลือก',
        onclick: function () { resetSelected(g, selected); } }));
      if (canStructure) actions.push(h('button', { class: 'btn btn-ghost', type: 'button', text: 'จัดการครูผู้สอน',
        onclick: function () { openTeachers(g); } }));

      var flash = RLP.router.takeFlash();
      UI.mount(
        h('p', null, h('a', { href: '#groups', text: '← กลุ่มเรียนทั้งหมด' })),
        flash ? UI.alert('ok', flash) : null,
        UI.pageHeader(g.groupName, (g.subjectCode ? g.subjectCode + ' ' + (g.subjectName || '') + ' · ' : '') +
          'นักเรียน ' + d.items.length + ' คน · ครู: ' + ((g.teachers || []).map(function (t) { return t.name; }).join(', ') || '-'), actions),
        UI.table(cols, d.items, 'ยังไม่มีนักเรียนในกลุ่มนี้ กด "นำเข้านักเรียน"'));
    }).catch(function (err) { UI.mount(h('p', null, h('a', { href: '#groups', text: '← กลุ่มเรียนทั้งหมด' })), UI.errorBox(err)); });
  }

  function withdraw(groupId, r) {
    UI.askReason('ถอน ' + RLP.util.fullName(r) + ' ออกจากกลุ่ม',
      'บัญชีนักเรียนและประวัติการสอบยังอยู่ครบ แค่ไม่อยู่ในกลุ่มนี้แล้ว', 'ถอนออก').then(function (reason) {
      if (!reason) return;
      RLP.api.call('academic.enroll.withdraw', { groupId: groupId, studentUserId: r.studentUserId, reason: reason })
        .then(function () { UI.toast('ถอนออกจากกลุ่มแล้ว'); RLP.router.render(); })
        .catch(function (err) { UI.toast(err.message, 'error'); });
    });
  }

  function resetSelected(g, selected) {
    var list = Object.keys(selected).map(function (k) { return selected[k]; });
    if (!list.length) { UI.toast('กรุณาเลือกนักเรียนอย่างน้อย 1 คน', 'error'); return; }
    if (list.length > RLP.config.MAX_IMPORT_ROWS_PER_CALL) {
      UI.toast('รีเซ็ตได้ครั้งละไม่เกิน ' + RLP.config.MAX_IMPORT_ROWS_PER_CALL + ' คน', 'error'); return;
    }
    UI.askReason('รีเซ็ตรหัสผ่าน ' + list.length + ' คน',
      'นักเรียนที่เลือกจะได้รหัสผ่านใหม่ และถูกออกจากระบบทุกเครื่อง ต้องตั้งรหัสใหม่เมื่อเข้าครั้งถัดไป', 'รีเซ็ต').then(function (reason) {
      if (!reason) return;
      var idemKey = RLP.api.newIdemKey();
      RLP.api.call('users.students.resetPassword', { studentUserIds: list.map(function (r) { return r.studentUserId; }), reason: reason },
        { idemKey: idemKey }).then(function (d) {
        if (!d.credentials) { UI.toast('รีเซ็ตแล้ว แต่ไม่ได้รับรหัส (คำขอซ้ำ) กรุณารีเซ็ตใหม่', 'error'); return; }
        RLP.state.credentials = { title: 'รหัสผ่านใหม่ (รีเซ็ต) — ' + g.groupName, items: d.credentials, createdAt: new Date() };
        RLP.router.go('credentials');
      }).catch(function (err) { UI.toast(err.message, 'error'); });
    });
  }

  /** มอบหมาย/ถอนครูผู้สอน (Admin) */
  function openTeachers(g) {
    RLP.api.call('admin.users.list', { userType: 'STAFF', status: 'ACTIVE', pageSize: 200 }).then(function (d) {
      var teachers = d.items.filter(function (u) { return u.roles.indexOf('TEACHER') >= 0; });
      var current = (g.teachers || []).map(function (t) { return t.userId; });
      var sel = UI.select('teacherUserId', teachers.filter(function (t) { return current.indexOf(t.userId) < 0; })
        .map(function (t) { return { value: t.userId, label: RLP.util.fullName(t) + ' (' + t.loginId + ')' }; }));
      var role = UI.select('teachRole', [{ value: 'MAIN', label: 'ครูหลัก' }, { value: 'CO', label: 'ครูร่วม' }]);
      var list = h('ul', { class: 'plain' }, (g.teachers || []).map(function (t) {
        return h('li', null, t.name + ' (' + (t.teachRole === 'CO' ? 'ครูร่วม' : 'ครูหลัก') + ') ',
          h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: 'ถอน', onclick: function () {
            UI.askReason('ถอน ' + t.name + ' ออกจากกลุ่ม').then(function (reason) {
              if (!reason) return;
              RLP.api.call('academic.teaching.unassign', { groupId: g.groupId, teacherUserId: t.userId, reason: reason })
                .then(function () { UI.toast('ถอนครูแล้ว'); RLP.router.render(); m.close(); })
                .catch(function (err) { UI.toast(err.message, 'error'); });
            });
          } }));
      }));
      var m = UI.modal('ครูผู้สอน: ' + g.groupName, [
        h('h3', { text: 'ครูปัจจุบัน' }), (g.teachers || []).length ? list : h('p', { class: 'muted', text: 'ยังไม่มี' }),
        h('h3', { text: 'เพิ่มครู' }),
        sel.options.length ? [UI.field('ครู', sel), UI.field('บทบาท', role)] : h('p', { class: 'muted', text: 'ไม่มีครูที่เพิ่มได้ (สร้างบัญชีครูที่เมนู ผู้ใช้)' })
      ], [
        { text: 'ปิด', kind: 'btn-ghost' },
        { text: 'เพิ่มครู', kind: 'btn-primary', onClick: function (close) {
          if (!sel.value) return;
          RLP.api.call('academic.teaching.assign', { groupId: g.groupId, teacherUserId: sel.value, teachRole: role.value })
            .then(function () { close(); UI.toast('เพิ่มครูแล้ว'); RLP.router.render(); })
            .catch(function (err) { UI.toast(err.message, 'error'); });
        } }
      ]);
    }).catch(function (err) { UI.toast(err.message, 'error'); });
  }

  RLP.router.add('groups', { render: renderList, staffOnly: true, perm: 'academic.manage' });
  RLP.router.add('group', { render: renderDetail, staffOnly: true, perm: 'academic.manage' });
  RLP.groups = { openGroupForm: openGroupForm };
})();
