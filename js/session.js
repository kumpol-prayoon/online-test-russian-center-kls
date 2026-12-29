/**
 * session.js — สถานะการเข้าสู่ระบบ
 * - Token เก็บใน sessionStorage (ปิดแท็บ = ออกจากระบบ) ไม่ใช้ Cookie
 * - DeviceID เก็บใน localStorage (ผูก Token กับเบราว์เซอร์นี้ กัน Token หลุดไปใช้ที่อื่นแบบง่ายๆ
 *   แต่ไม่ใช่หลักฐานว่าเป็นเครื่องเดิม: คนที่คัดลอกทั้ง Token และ DeviceID ไปได้ก็ใช้ได้ — Prompt 11 SEC-13)
 * - ข้อมูลผู้ใช้/สิทธิ์ใช้จัดเมนูเท่านั้น Server ตรวจสิทธิ์จริงทุกคำขอ
 */
(function () {
  'use strict';
  var S = RLP.session = {};
  var K = { token: 'rlp.token', me: 'rlp.me', device: 'rlp.deviceId', env: 'rlp.env' };

  function ss() { try { return window.sessionStorage; } catch (e) { return null; } }
  function ls() { try { return window.localStorage; } catch (e) { return null; } }

  /** สภาพแวดล้อม: ?env=test|prod (จำในแท็บ) — prod ยังไม่ตั้ง URL = test */
  S.env = function () {
    var m = /[?&]env=(test|prod)\b/.exec(window.location.search);
    if (m && ss()) ss().setItem(K.env, m[1]);
    var e = (m && m[1]) || (ss() && ss().getItem(K.env)) || 'prod';
    if (e === 'prod' && !RLP.config.API_URLS.prod) e = 'test';
    return e;
  };
  S.apiUrl = function () { return RLP.config.API_URLS[S.env()]; };
  /** เวอร์ชันที่ส่งให้ Server ของสภาพแวดล้อมนี้ */
  S.clientVersion = function () { return RLP.config.CLIENT_VERSIONS[S.env()]; };
  /** ระบบนี้ใช้เวอร์ชันนี้ขึ้นไปหรือยัง (ซ่อนปุ่มของความสามารถที่ Server ยังไม่มี) */
  S.supports = function (ver) {
    var a = S.clientVersion().split('.').map(Number), b = ver.split('.').map(Number);
    for (var i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
    return true;
  };

  S.deviceId = function () {
    var store = ls();
    var id = store && store.getItem(K.device);
    if (!id || !/^[A-Za-z0-9-]{8,64}$/.test(id)) {
      id = 'd-' + RLP.util.randomId(30);
      if (store) store.setItem(K.device, id);
    }
    return id;
  };

  S.token = function () { return (ss() && ss().getItem(K.token)) || ''; };
  S.setToken = function (t) { if (ss()) ss().setItem(K.token, t); };

  /** ข้อมูลจาก auth.me (ไม่มีค่าลับ) */
  S.me = function () {
    try { return JSON.parse((ss() && ss().getItem(K.me)) || 'null'); } catch (e) { return null; }
  };
  S.setMe = function (me) { if (ss()) ss().setItem(K.me, JSON.stringify(me)); };

  S.clear = function () {
    if (ss()) { ss().removeItem(K.token); ss().removeItem(K.me); }
    RLP.state = {}; // ล้างข้อมูลในหน่วยความจำ (เช่น ใบแจกรหัสผ่าน)
  };

  S.isLoggedIn = function () { return !!S.token(); };

  /** มีสิทธิ์ (สำหรับแสดงเมนู) mode: 'read' | 'write' */
  S.can = function (perm, mode) {
    var me = S.me();
    var p = me && me.permissions && me.permissions[perm];
    if (!p) return false;
    return mode === 'write' ? !!p.write : !!p.read;
  };
  S.hasRole = function (r) {
    var me = S.me();
    return !!(me && me.user && me.user.roles && me.user.roles.indexOf(r) >= 0);
  };
  S.isStudent = function () {
    var me = S.me();
    return !!(me && me.user && me.user.userType === 'STUDENT');
  };

  RLP.state = {};
})();
