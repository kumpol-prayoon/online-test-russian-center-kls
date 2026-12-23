/**
 * credentials.js — ใบแจกรหัสผ่านเริ่มต้น (#credentials) สำหรับพิมพ์แล้วตัดแจกนักเรียน
 * - รหัสผ่านจริงอยู่ในหน่วยความจำของหน้านี้เท่านั้น (ไม่เก็บใน Storage ไม่ส่งกลับ Server)
 * - ออกจากระบบ/ปิดแท็บ/กด "ล้าง" = หายทันที ถ้าทำหายต้องรีเซ็ตรหัสใหม่
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h;

  function siteUrl() {
    return window.location.origin + window.location.pathname.replace(/index\.html$/, '');
  }

  function render() {
    var c = RLP.state.credentials;
    var flash = RLP.router.takeFlash();
    if (!c || !c.items || !c.items.length) {
      UI.mount(UI.pageHeader('ใบแจกรหัสผ่าน'), flash ? UI.alert('ok', flash) : null,
        UI.alert('info', 'ไม่มีรหัสผ่านที่รอพิมพ์ (รหัสแสดงครั้งเดียวหลังนำเข้าหรือรีเซ็ต) ถ้าทำหาย ให้รีเซ็ตรหัสผ่านใหม่ที่หน้ากลุ่มเรียน'),
        h('a', { class: 'btn', href: '#groups', text: 'ไปที่กลุ่มเรียน' }));
      return;
    }
    var me = RLP.session.me() || {};
    var school = me.schoolName || RLP.config.SCHOOL_NAME_FALLBACK;
    var url = siteUrl();
    var slips = c.items.map(function (x) {
      return h('div', { class: 'slip' },
        h('div', { class: 'slip-head', text: school + ' · ระบบสอบออนไลน์ ภาษารัสเซีย' }),
        h('div', { class: 'slip-name', text: x.name + (x.classDisplay ? '  ' + x.classDisplay : '') + (x.classNo ? ' เลขที่ ' + x.classNo : '') }),
        h('div', { class: 'slip-row' }, h('span', { text: 'รหัสผู้ใช้' }), h('strong', { class: 'mono', text: x.studentCode })),
        h('div', { class: 'slip-row' }, h('span', { text: 'รหัสผ่านเริ่มต้น' }), h('strong', { class: 'mono', text: x.initialPassword })),
        h('div', { class: 'slip-foot', text: 'เข้าที่ ' + url + ' แล้วตั้งรหัสผ่านใหม่ทันที ห้ามบอกรหัสผ่านกับผู้อื่น' }));
    });
    var clearBtn = h('button', { class: 'btn btn-ghost', type: 'button', text: 'ล้างรหัสออกจากหน้าจอ', onclick: function () {
      UI.confirm('ล้างรหัสผ่าน', 'ถ้ายังไม่ได้พิมพ์ จะดูรหัสนี้อีกไม่ได้ ต้องรีเซ็ตใหม่', 'ล้าง', true).then(function (ok) {
        if (!ok) return;
        RLP.state.credentials = null;
        RLP.router.render();
      });
    } });
    UI.mount(
      h('div', { class: 'no-print' },
        flash ? UI.alert('ok', flash) : null,
        UI.pageHeader('ใบแจกรหัสผ่าน (' + c.items.length + ' คน)', c.title, [
          h('button', { class: 'btn btn-primary', type: 'button', text: '🖨 พิมพ์', onclick: function () { window.print(); } }),
          clearBtn,
          c.groupId ? h('a', { class: 'btn btn-ghost', href: '#group/' + encodeURIComponent(c.groupId), text: 'กลับไปที่กลุ่ม' }) : null]),
        UI.alert('warn', 'รหัสผ่านแสดงครั้งเดียวเท่านั้น ระบบไม่เก็บรหัสจริง กรุณาพิมพ์ก่อนออกจากหน้านี้ ' +
          'ห้ามบันทึกเป็นไฟล์หรือส่งในกลุ่มแชต ตัดแจกนักเรียนเป็นรายคน')),
      h('div', { class: 'slips' }, slips));
  }

  RLP.router.add('credentials', { render: render, staffOnly: true });
})();
