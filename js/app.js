/**
 * app.js — เริ่มระบบ: แถบเมนูตามสิทธิ์, ปุ่มออกจากระบบ, โหลดข้อมูลผู้ใช้
 */
(function () {
  'use strict';
  var h = RLP.ui.h;
  var app = RLP.app = {};

  /** เมนู: [route, ชื่อ, perm, mode] */
  var MENU = [
    ['home', 'หน้าแรก'],
    ['groups', 'กลุ่มเรียน', 'academic.manage', 'read'],
    ['objectives', 'ตัวชี้วัด', 'objective.manage', 'read'],
    ['qbank', 'คลังข้อสอบ', 'qbank.view', 'read'],
    ['exams', 'ข้อสอบ', 'qbank.view', 'read'],
    ['rounds', 'รอบสอบ', 'exam.assign', 'read'],
    ['admin-users', 'ผู้ใช้', 'user.manage', 'read'],
    ['admin-academic', 'ปีการศึกษา/วิชา', 'settings.manage', 'read'],
    ['admin-system', 'ระบบ', 'settings.manage', 'read'],
    ['audit', 'ประวัติการแก้ไข', 'audit.view', 'read']
  ];

  app.renderChrome = function (current) {
    var S = RLP.session;
    var bar = document.getElementById('topbar');
    var env = document.getElementById('envTag');
    env.hidden = S.env() !== 'test';
    env.textContent = 'สภาพแวดล้อมทดสอบ (TEST) — ข้อมูลไม่ใช่ของจริง';
    document.body.classList.toggle('is-login', current === 'login');   // พื้นหลังหน้าเข้าสู่ระบบ (หน้าตาเท่านั้น)
    var me = S.me();
    if (!S.isLoggedIn() || !me || current === 'login') { bar.hidden = true; return; }
    bar.hidden = false;
    document.getElementById('whoName').textContent = RLP.util.fullName(me.user) || me.user.loginId;
    var nav = RLP.ui.clear(document.getElementById('nav'));
    if (me.mustChangePassword) return;
    MENU.forEach(function (m) {
      if (m[2] && !S.can(m[2], m[3])) return;
      if (S.isStudent() && m[0] !== 'home') return;
      nav.appendChild(h('a', { href: '#' + m[0], class: current === m[0] ? 'active' : '', text: m[1] }));
    });
  };

  /** โหลด auth.me ใหม่ (หลัง Login/เปลี่ยนรหัส/เปิดหน้าเว็บ) */
  app.refreshMe = function () {
    return RLP.api.call('auth.me', {}).then(function (me) {
      RLP.session.setMe(me);
      return me;
    });
  };

  app.logout = function () {
    var done = function () { RLP.session.clear(); RLP.router.go('login', 'ออกจากระบบแล้ว'); };
    if (!RLP.session.isLoggedIn()) return done();
    RLP.api.call('auth.logout', {}).then(done, done);
  };

  document.addEventListener('DOMContentLoaded', function () {
    // ห้ามแสดงหน้าเว็บนี้ใน iframe ของเว็บอื่น (กันหลอกให้กดปุ่ม) — ชั้นเสริมเท่านั้น
    // GitHub Pages ตั้ง Header frame-ancestors ไม่ได้ (Prompt 11 SEC-16)
    if (window.top !== window.self) {
      RLP.ui.mount(RLP.ui.alert('error', 'กรุณาเปิดระบบสอบในแท็บของเบราว์เซอร์โดยตรง'));
      return;
    }
    document.getElementById('logoutBtn').addEventListener('click', app.logout);
    RLP.session.env(); // จำ ?env= ไว้ในแท็บ
    if (RLP.session.isLoggedIn()) {
      app.refreshMe().then(function () { RLP.router.render(); }, function () { RLP.router.render(); });
    } else {
      RLP.router.render();
    }
  });
})();
