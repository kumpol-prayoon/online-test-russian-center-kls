/**
 * adminUsers.js — จัดการผู้ใช้ (#admin-users) สำหรับผู้ดูแลระบบ
 * - สร้างบัญชีครู/เจ้าหน้าที่ (รหัสผ่านเริ่มต้นแสดงครั้งเดียว)
 * - กำหนดบทบาท, ปิด/เปิดบัญชี, รีเซ็ตรหัสผ่าน — ทุกอย่างต้องระบุเหตุผล (บันทึก AuditLog)
 * - บัญชีนักเรียนสร้างจากหน้า "นำเข้านักเรียน" ของกลุ่มเรียนเท่านั้น
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h, U = RLP.util, S = RLP.session;
  var ROLE_TH = { STUDENT: 'นักเรียน', TEACHER: 'ครู', HEAD: 'หัวหน้ากลุ่มสาระ', ADMIN: 'ผู้ดูแลระบบ' };
  var filter = { q: '', userType: 'STAFF', status: '', page: 1 };

  function render() {
    var q = h('input', { type: 'search', placeholder: 'ค้นหา ชื่อ / รหัส', value: filter.q, maxlength: 50 });
    var type = UI.select('userType', [{ value: '', label: 'ทุกประเภท' }, { value: 'STAFF', label: 'ครู/เจ้าหน้าที่' }, { value: 'STUDENT', label: 'นักเรียน' }], filter.userType);
    var status = UI.select('status', [{ value: '', label: 'ทุกสถานะ' }, { value: 'ACTIVE', label: 'ใช้งาน' }, { value: 'DISABLED', label: 'ปิดบัญชี' }], filter.status);
    var go = function () { filter.q = q.value.trim(); filter.userType = type.value; filter.status = status.value; filter.page = 1; load(); };
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
    type.addEventListener('change', go); status.addEventListener('change', go);
    var body = h('div');
    UI.mount(
      UI.pageHeader('ผู้ใช้และบทบาท', 'นักเรียนสร้างจากหน้า นำเข้านักเรียน ของกลุ่มเรียน',
        S.can('user.manage', 'write') ? h('button', { class: 'btn btn-primary', type: 'button', text: '+ เพิ่มบัญชีครู', onclick: openCreate }) : null),
      h('div', { class: 'card filters' }, q, type, status, h('button', { class: 'btn', type: 'button', text: 'ค้นหา', onclick: go })),
      body);
    function load() {
      UI.clear(body).appendChild(UI.loading());
      var p = { page: filter.page, pageSize: 50 };
      if (filter.q) p.q = filter.q;
      if (filter.userType) p.userType = filter.userType;
      if (filter.status) p.status = filter.status;
      RLP.api.call('admin.users.list', p).then(function (d) {
        UI.clear(body);
        var canWrite = S.can('user.manage', 'write');
        body.appendChild(UI.table([
          { label: 'รหัสผู้ใช้', class: 'mono', get: function (u) { return u.loginId; } },
          { label: 'ชื่อ', get: function (u) { return U.fullName(u); } },
          { label: 'บทบาท', get: function (u) { return u.roles.map(function (r) { return ROLE_TH[r] || r; }).join(', '); } },
          { label: 'สถานะ', get: function (u) {
            if (u.status !== 'ACTIVE') return UI.badge('ปิดบัญชี', 'gray');
            if (u.lockedMinutes > 0) return UI.badge('ล็อก ' + u.lockedMinutes + ' นาที', 'warn');
            if (u.mustChangePassword) return UI.badge('รอตั้งรหัสใหม่', 'warn');
            return UI.badge('ใช้งาน', 'ok');
          } },
          { label: 'เข้าล่าสุด', get: function (u) { return U.thaiDateTime(u.lastLoginAt); } },
          { label: '', get: function (u) { return canWrite ? rowActions(u) : ''; } }
        ], d.items, 'ไม่พบผู้ใช้'));
        var pages = Math.ceil(d.total / d.pageSize);
        if (pages > 1) body.appendChild(h('div', { class: 'pager' },
          h('button', { class: 'btn btn-small', type: 'button', text: '‹ ก่อนหน้า', disabled: d.page <= 1, onclick: function () { filter.page--; load(); } }),
          ' หน้า ' + d.page + '/' + pages + ' ',
          h('button', { class: 'btn btn-small', type: 'button', text: 'ถัดไป ›', disabled: d.page >= pages, onclick: function () { filter.page++; load(); } })));
      }).catch(function (err) { UI.clear(body).appendChild(UI.errorBox(err)); });
    }
    load();
  }

  function rowActions(u) {
    var me = S.me();
    var self = me && me.user && me.user.userId === u.userId;
    return h('span', { class: 'row-actions' },
      u.userType === 'STAFF' ? h('button', { class: 'btn btn-small', type: 'button', text: 'บทบาท', onclick: function () { openRoles(u); } }) : null,
      !self ? h('button', { class: 'btn btn-small', type: 'button', text: 'รีเซ็ตรหัส', onclick: function () { resetPw(u); } }) : null,
      !self ? h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: u.status === 'ACTIVE' ? 'ปิดบัญชี' : 'เปิดบัญชี',
        onclick: function () { setStatus(u); } }) : null);
  }

  function rolesList() {
    return RLP.api.call('admin.roles.list', {}).then(function (d) {
      return d.items.filter(function (r) { return r.status === 'ACTIVE' && r.roleId !== 'STUDENT'; });
    });
  }

  function roleChecks(roles, current) {
    return h('div', { class: 'checks' }, roles.map(function (r) {
      return h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'roles', value: r.roleId, checked: current.indexOf(r.roleId) >= 0 }),
        ' ' + (ROLE_TH[r.roleId] || r.nameTH) + ' (' + r.roleId + ')');
    }));
  }
  function checkedRoles(form) {
    return Array.prototype.slice.call(form.querySelectorAll('input[name=roles]:checked')).map(function (i) { return i.value; });
  }

  function openCreate() {
    rolesList().then(function (roles) {
      var f = {
        loginId: h('input', { name: 'loginId', maxlength: 30, autocapitalize: 'none', placeholder: 'เช่น somchai.k' }),
        prefix: h('input', { name: 'prefix', maxlength: 30, placeholder: 'ครู / นาย / นางสาว' }),
        firstName: h('input', { name: 'firstName', maxlength: 80 }),
        lastName: h('input', { name: 'lastName', maxlength: 80 }),
        email: h('input', { name: 'email', type: 'email', maxlength: 120 })
      };
      var checks = roleChecks(roles, ['TEACHER']);
      var form = h('form', { novalidate: true },
        UI.field('ชื่อผู้ใช้ (ใช้ Login)', f.loginId, 'อังกฤษพิมพ์เล็ก ตัวเลข จุด ขีดล่าง 3–30 ตัว ขึ้นต้นด้วยตัวอักษร'),
        UI.field('คำนำหน้า', f.prefix), UI.field('ชื่อ', f.firstName), UI.field('นามสกุล', f.lastName), UI.field('อีเมล (ถ้ามี)', f.email),
        h('div', { class: 'field' }, h('label', { text: 'บทบาท' }), checks, h('div', { class: 'field-error', 'data-for': 'roles' })));
      var msg = h('div');
      var idemKey = RLP.api.newIdemKey();
      UI.modal('เพิ่มบัญชีครู/เจ้าหน้าที่', [msg, form], [
        { text: 'ยกเลิก', kind: 'btn-ghost' },
        { text: 'สร้างบัญชี', kind: 'btn-primary', onClick: function (close) {
          var p = { loginId: f.loginId.value.trim(), userType: 'STAFF', prefix: f.prefix.value.trim(), firstName: f.firstName.value.trim(),
            lastName: f.lastName.value.trim(), email: f.email.value.trim(), roles: checkedRoles(form) };
          UI.clear(msg);
          RLP.api.call('admin.users.create', p, { idemKey: idemKey }).then(function (d) {
            close();
            RLP.router.render();
            if (d.initialPassword) UI.showOneTimePassword('สร้างบัญชีแล้ว', d.user.loginId, U.fullName(d.user), d.initialPassword);
            else UI.toast('สร้างบัญชีแล้ว (ไม่ได้รับรหัสผ่าน กรุณารีเซ็ตรหัส)', 'error');
          }).catch(function (err) { msg.appendChild(UI.errorBox(err)); UI.showFieldErrors(form, err); });
        } }
      ]);
    }).catch(function (err) { UI.toast(err.message, 'error'); });
  }

  function openRoles(u) {
    rolesList().then(function (roles) {
      var form = h('form', null, roleChecks(roles, u.roles));
      var reason = h('textarea', { rows: 2, maxlength: 300, placeholder: 'เหตุผล (บันทึกในประวัติ)' });
      var msg = h('div');
      UI.modal('บทบาทของ ' + U.fullName(u), [msg, form, UI.field('เหตุผล', reason),
        UI.alert('info', 'เมื่อเปลี่ยนบทบาท ผู้ใช้จะถูกออกจากระบบทุกเครื่อง')], [
        { text: 'ยกเลิก', kind: 'btn-ghost' },
        { text: 'บันทึก', kind: 'btn-primary', onClick: function (close) {
          UI.clear(msg);
          RLP.api.call('admin.users.setRoles', { userId: u.userId, roles: checkedRoles(form), reason: reason.value.trim() })
            .then(function () { close(); UI.toast('บันทึกบทบาทแล้ว'); RLP.router.render(); })
            .catch(function (err) { msg.appendChild(UI.errorBox(err)); });
        } }
      ]);
    }).catch(function (err) { UI.toast(err.message, 'error'); });
  }

  function setStatus(u) {
    var to = u.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    UI.askReason((to === 'DISABLED' ? 'ปิดบัญชี ' : 'เปิดบัญชี ') + U.fullName(u),
      to === 'DISABLED' ? 'ผู้ใช้จะเข้าระบบไม่ได้และถูกออกจากระบบทันที ข้อมูลและประวัติยังอยู่ครบ' : '').then(function (reason) {
      if (!reason) return;
      RLP.api.call('admin.users.setStatus', { userId: u.userId, status: to, reason: reason })
        .then(function () { UI.toast('บันทึกแล้ว'); RLP.router.render(); })
        .catch(function (err) { UI.toast(err.message, 'error'); });
    });
  }

  function resetPw(u) {
    UI.askReason('รีเซ็ตรหัสผ่าน ' + U.fullName(u), 'ผู้ใช้จะได้รหัสผ่านใหม่ (แสดงครั้งเดียว) และถูกออกจากระบบทุกเครื่อง', 'รีเซ็ต').then(function (reason) {
      if (!reason) return;
      var idemKey = RLP.api.newIdemKey();
      var call = u.userType === 'STUDENT'
        ? RLP.api.call('users.students.resetPassword', { studentUserIds: [u.userId], reason: reason }, { idemKey: idemKey }).then(function (d) {
          var c = d.credentials && d.credentials[0];
          return c ? { loginId: c.studentCode, name: c.name, initialPassword: c.initialPassword } : null;
        })
        : RLP.api.call('admin.users.resetPassword', { userId: u.userId, reason: reason }, { idemKey: idemKey });
      call.then(function (d) {
        if (d && d.initialPassword) UI.showOneTimePassword('รีเซ็ตรหัสผ่านแล้ว', d.loginId, d.name, d.initialPassword);
        else UI.toast('รีเซ็ตแล้ว แต่ไม่ได้รับรหัส กรุณารีเซ็ตใหม่', 'error');
        RLP.router.render();
      }).catch(function (err) { UI.toast(err.message, 'error'); });
    });
  }

  RLP.router.add('admin-users', { render: render, staffOnly: true, perm: 'user.manage' });
})();
