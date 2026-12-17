/**
 * login.js — หน้าเข้าสู่ระบบ และหน้าเปลี่ยนรหัสผ่าน
 * นักเรียนใช้รหัสนักเรียน 5 หลัก (พิมพ์ 4 หลักได้ ระบบเติม 0 ให้) ครูใช้ชื่อผู้ใช้ภาษาอังกฤษ
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h;

  function deviceHint() {
    var ua = navigator.userAgent || '';
    if (/iPad|Macintosh.*Mobile/.test(ua)) return 'iPad';
    if (/iPhone/.test(ua)) return 'iPhone';
    if (/Android/.test(ua)) return 'Android';
    if (/Windows/.test(ua)) return 'Windows';
    if (/Mac OS/.test(ua)) return 'Mac';
    return 'อื่นๆ';
  }

  function renderLogin() {
    if (RLP.session.isLoggedIn() && RLP.session.me()) return RLP.router.go('home');
    var flash = RLP.router.takeFlash();
    var login = h('input', { name: 'loginId', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false',
      required: true, maxlength: 40, inputmode: 'text' });
    var pw = h('input', { name: 'password', type: 'password', autocomplete: 'current-password', required: true, maxlength: 64 });
    var msg = h('div');
    var btn = h('button', { class: 'btn btn-primary btn-block', type: 'submit', text: 'เข้าสู่ระบบ' });
    var form = h('form', { class: 'card narrow login-card', novalidate: true },
      h('div', { class: 'login-emblem', 'aria-hidden': 'true' }),
      h('h1', { class: 'center', text: 'ระบบสอบออนไลน์' }),
      h('p', { class: 'center login-ru', lang: 'ru', text: 'Система онлайн-тестирования' }),
      h('div', { class: 'ornament', 'aria-hidden': 'true' }, h('i')),
      h('p', { class: 'center muted login-school', text: 'วิชาภาษารัสเซีย · ' + RLP.config.SCHOOL_NAME_FALLBACK }),
      flash ? UI.alert('info', flash) : null,
      msg,
      UI.field('รหัสนักเรียน หรือ ชื่อผู้ใช้ (ครู)', login),
      UI.field('รหัสผ่าน', pw),
      btn);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      UI.clear(msg);
      var id = login.value.trim();
      if (!id || !pw.value) { msg.appendChild(UI.alert('error', 'กรุณากรอกรหัสผู้ใช้และรหัสผ่าน')); return; }
      // ไม่แปลงรหัสเป็นตัวเลข: ส่งเป็นข้อความ (Server เติม 0 ให้รหัส 4 หลัก)
      UI.busy(btn, RLP.api.call('auth.login', { loginId: id, password: pw.value, deviceHint: deviceHint() })
        .then(function (d) {
          pw.value = '';
          RLP.session.setToken(d.token);
          return RLP.app.refreshMe();
        })
        .then(function (me) {
          RLP.router.go(me.mustChangePassword ? 'change-password' : 'home');
        })
        .catch(function (err) {
          pw.value = '';
          msg.appendChild(UI.errorBox(err));
        }), 'กำลังเข้าสู่ระบบ…');
    });
    UI.mount(form);
  }

  function renderChangePassword() {
    var me = RLP.session.me();
    var isStaff = me && me.user && me.user.userType === 'STAFF';
    var min = isStaff ? 10 : 8;
    var oldPw = h('input', { name: 'oldPassword', type: 'password', autocomplete: 'current-password', maxlength: 64 });
    var newPw = h('input', { name: 'newPassword', type: 'password', autocomplete: 'new-password', maxlength: 64 });
    var newPw2 = h('input', { name: 'newPassword2', type: 'password', autocomplete: 'new-password', maxlength: 64 });
    var msg = h('div');
    var btn = h('button', { class: 'btn btn-primary btn-block', type: 'submit', text: 'บันทึกรหัสผ่านใหม่' });
    var form = h('form', { class: 'card narrow', novalidate: true },
      h('h1', { text: 'ตั้งรหัสผ่านใหม่' }),
      me && me.mustChangePassword ? UI.alert('info', 'เข้าสู่ระบบครั้งแรก หรือรหัสถูกรีเซ็ต กรุณาตั้งรหัสผ่านของตนเองก่อนใช้งาน') : null,
      msg,
      UI.field('รหัสผ่านปัจจุบัน (รหัสที่ได้รับจากครู)', oldPw),
      UI.field('รหัสผ่านใหม่', newPw, 'อย่างน้อย ' + min + ' ตัว' + (isStaff ? '' : ' มีทั้งตัวอักษรและตัวเลข (ห้ามใช้วันเกิด)') +
        ' ไม่มีช่องว่าง ไม่ซ้ำกับรหัสผู้ใช้ — จำให้ได้ ห้ามบอกเพื่อน'),
      UI.field('พิมพ์รหัสผ่านใหม่อีกครั้ง', newPw2),
      btn,
      me && !me.mustChangePassword ? h('p', { class: 'center' }, h('a', { href: '#home', text: 'ยกเลิก' })) : null);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      UI.clear(msg);
      UI.showFieldErrors(form, null);
      if (newPw.value !== newPw2.value) {
        UI.showFieldErrors(form, { fields: { newPassword2: 'รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน' } });
        return;
      }
      if (newPw.value.length < min) {
        UI.showFieldErrors(form, { fields: { newPassword: 'รหัสผ่านต้องยาวอย่างน้อย ' + min + ' ตัว' } });
        return;
      }
      // ตรวจเบื้องต้นเพื่อความสะดวก Server ตรวจจริงอีกครั้งเสมอ
      if (!isStaff && (!/[0-9]/.test(newPw.value) || /^[0-9]+$/.test(newPw.value))) {
        UI.showFieldErrors(form, { fields: { newPassword: 'รหัสผ่านต้องมีทั้งตัวเลขและตัวอักษร (ห้ามเป็นตัวเลขล้วน เช่น วันเกิด)' } });
        return;
      }
      UI.busy(btn, RLP.api.call('auth.changePassword', { oldPassword: oldPw.value, newPassword: newPw.value })
        .then(function (d) {
          RLP.session.setToken(d.token);
          oldPw.value = newPw.value = newPw2.value = '';
          return RLP.app.refreshMe();
        })
        .then(function () {
          UI.toast('เปลี่ยนรหัสผ่านเรียบร้อย');
          RLP.router.go('home');
        })
        .catch(function (err) {
          if (RLP.api.isAuthError(err)) return;
          msg.appendChild(UI.errorBox(err));
          UI.showFieldErrors(form, err);
        }));
    });
    UI.mount(form);
  }

  RLP.router.add('login', { public: true, render: renderLogin });
  RLP.router.add('change-password', { render: renderChangePassword });
})();
