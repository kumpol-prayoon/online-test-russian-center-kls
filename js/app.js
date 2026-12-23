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
    ['reports', 'รายงาน / ส่งออกคะแนน', 'report.view', 'read'],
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
    var nav = RLP.ui.clear(document.getElementById('nav'));
    // เมนูด้านข้างเฉพาะครู/Admin (นักเรียนมีหน้าเดียว ไม่ต้องมีเมนู)
    var side = S.isLoggedIn() && me && current !== 'login' && !me.mustChangePassword && !S.isStudent();
    setSidebar(side);
    if (!S.isLoggedIn() || !me || current === 'login') { bar.hidden = true; return; }
    bar.hidden = false;
    document.getElementById('whoName').textContent = RLP.util.fullName(me.user) || me.user.loginId;
    if (!side) return;
    MENU.forEach(function (m) {
      if (m[2] && !S.can(m[2], m[3])) return;
      nav.appendChild(h('a', { href: '#' + m[0], class: current === m[0] ? 'active' : '', text: m[1],
        'aria-current': current === m[0] ? 'page' : null }));
    });
  };

  /* ---------- เมนูด้านข้าง หุบ/เลื่อนออก (หน้าตาเท่านั้น — Server ตรวจสิทธิ์ทุกคำขอ) ----------
   * จอกว้าง (≥1024px): เมนูอยู่ข้างเนื้อหา เปิดค้างไว้ จำค่าที่เลือกไว้ในเครื่อง
   * จอแคบ (iPad แนวตั้ง/โทรศัพท์): เมนูเลื่อนออกมาทับเนื้อหา กดลิงก์/พื้นหลัง/Esc แล้วหุบ */
  var WIDE = window.matchMedia ? window.matchMedia('(min-width: 1024px)') : { matches: false };
  var PREF = 'rlp.ui.sidebar';
  function isWide() { return !!WIDE.matches; }
  function setOpen(open) {
    document.body.classList.toggle('sidebar-open', !!open);
    var btn = document.getElementById('menuBtn');
    if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    document.getElementById('sideBackdrop').hidden = !(open && !isWide());
  }
  function prefOpen() {
    if (!isWide()) return false;
    try { return localStorage.getItem(PREF) !== '0'; } catch (e) { return true; }
  }
  function setSidebar(on) {
    document.body.classList.toggle('has-sidebar', !!on);
    document.getElementById('sidebar').hidden = !on;
    document.getElementById('menuBtn').hidden = !on;
    var wasOn = setSidebar.on;
    setSidebar.on = !!on;
    if (!on) setOpen(false);
    else if (!wasOn) setOpen(prefOpen());
    else if (!isWide()) setOpen(false);   // เปลี่ยนหน้าบนจอแคบ → หุบเมนู
  }
  function toggleSidebar() {
    var open = !document.body.classList.contains('sidebar-open');
    setOpen(open);
    if (isWide()) { try { localStorage.setItem(PREF, open ? '1' : '0'); } catch (e) { /* ไม่เป็นไร */ } }
  }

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
    document.getElementById('menuBtn').addEventListener('click', toggleSidebar);
    document.getElementById('sideBackdrop').addEventListener('click', function () { setOpen(false); });
    document.getElementById('nav').addEventListener('click', function (e) { if (e.target.closest('a') && !isWide()) setOpen(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !isWide() && document.body.classList.contains('sidebar-open')) setOpen(false);
    });
    if (WIDE.addEventListener) WIDE.addEventListener('change', function () { if (setSidebar.on) setOpen(prefOpen()); });
    RLP.session.env(); // จำ ?env= ไว้ในแท็บ
    if (RLP.session.isLoggedIn()) {
      app.refreshMe().then(function () { RLP.router.render(); }, function () { RLP.router.render(); });
    } else {
      RLP.router.render();
    }
  });
})();
