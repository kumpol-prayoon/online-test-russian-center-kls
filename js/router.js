/**
 * router.js — เปลี่ยนหน้าด้วย #hash เช่น #groups, #group/GRP-20261216-ABCDE
 * routes: { name: { render(params), perm?, mode?, staffOnly?, public? } }
 * การซ่อนหน้าตามสิทธิ์เป็นแค่ความสะดวก Server ตรวจสิทธิ์ทุกคำขอเสมอ
 */
(function () {
  'use strict';
  var R = RLP.router = { routes: {}, flash: '' };

  R.add = function (name, def) { R.routes[name] = def; };

  /** ไปหน้า (flash = ข้อความแสดงบนหน้าถัดไป) */
  R.go = function (name, flash) {
    if (flash) R.flash = flash;
    var target = '#' + name;
    if (window.location.hash === target) R.render();
    else window.location.hash = target;
  };

  R.takeFlash = function () { var f = R.flash; R.flash = ''; return f; };

  R.render = function () {
    var raw = decodeURIComponent((window.location.hash || '#home').substring(1));
    var parts = raw.split('/');
    var name = parts[0] || 'home';
    var params = parts.slice(1);
    var def = R.routes[name];
    if (!def) { name = 'home'; def = R.routes.home; params = []; }

    var S = RLP.session;
    if (!def.public && !S.isLoggedIn()) return R.go('login');
    var me = S.me();
    if (!def.public && name !== 'change-password' && me && me.mustChangePassword) return R.go('change-password');
    if (def.staffOnly && S.isStudent()) return R.go('home');
    if (def.perm && !S.can(def.perm, def.mode || 'read')) {
      RLP.ui.mount(RLP.ui.pageHeader('ไม่มีสิทธิ์'), RLP.ui.alert('error', 'บัญชีของคุณไม่มีสิทธิ์เข้าหน้านี้'));
      return;
    }
    RLP.app.renderChrome(name);
    try {
      def.render(params);
    } catch (e) {
      RLP.ui.mount(RLP.ui.errorBox({ message: 'หน้าเว็บขัดข้อง กรุณารีเฟรช' }));
      if (window.console) console.error(e);
    }
  };

  window.addEventListener('hashchange', function () { R.render(); });
})();
