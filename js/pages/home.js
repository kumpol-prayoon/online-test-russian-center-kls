/**
 * home.js — หน้าแรกหลังเข้าสู่ระบบ (นักเรียน / ครู / Admin)
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h;

  function tile(href, title, desc) {
    return h('a', { class: 'tile', href: href }, h('strong', { text: title }), h('span', { class: 'muted', text: desc }));
  }

  function render() {
    var S = RLP.session, me = S.me();
    if (!me) return RLP.router.go('login');
    var term = me.currentTerm ? 'ภาคเรียนที่ ' + me.currentTerm.semester + '/' + me.currentTerm.academicYear : 'ยังไม่ได้ตั้งภาคเรียนปัจจุบัน';
    var name = RLP.util.fullName(me.user) || me.user.loginId;
    var flash = RLP.router.takeFlash();

    if (S.isStudent()) {
      UI.mount(
        UI.pageHeader('สวัสดี ' + name, term),
        flash ? UI.alert('info', flash) : null,
        RLP.myExams.box(),
        h('p', null, h('a', { href: '#change-password', text: 'เปลี่ยนรหัสผ่าน' })));
      return;
    }

    var tiles = [];
    if (S.can('academic.manage', 'read')) tiles.push(tile('#groups', 'กลุ่มเรียน', 'รายชื่อนักเรียน นำเข้า รีเซ็ตรหัสผ่าน'));
    if (S.can('objective.manage', 'read')) tiles.push(tile('#objectives', 'ตัวชี้วัด', 'ตัวชี้วัดของแต่ละวิชา'));
    if (S.can('qbank.view', 'read')) tiles.push(tile('#qbank', 'คลังข้อสอบ', 'เพิ่ม แก้ไข นำเข้า ส่งออกข้อสอบ'));
    if (S.can('qbank.view', 'read')) tiles.push(tile('#exams', 'ข้อสอบ', 'สร้างชุดข้อสอบ กฎสุ่ม ตั้งค่า เผยแพร่'));
    if (S.can('exam.assign', 'read')) tiles.push(tile('#rounds', 'รอบสอบ', 'แจกข้อสอบ กำหนดเวลา รหัสเข้าสอบ ติดตามผู้สอบ'));
    if (S.can('report.view', 'read')) tiles.push(tile('#reports', 'รายงาน / ส่งออกคะแนน', 'สถิติรายรอบ ส่งออก CSV สมุดคะแนน'));
    if (S.can('user.manage', 'read')) tiles.push(tile('#admin-users', 'ผู้ใช้และบทบาท', 'บัญชีครู สิทธิ์ ปิด/เปิดบัญชี'));
    if (S.can('settings.manage', 'read')) {
      tiles.push(tile('#admin-academic', 'ปีการศึกษา / รายวิชา', 'ภาคเรียน รหัสวิชา ห้องเรียน'));
      tiles.push(tile('#admin-system', 'ตั้งค่าระบบ', 'ค่าความปลอดภัย สถานะระบบ'));
    }
    if (S.can('audit.view', 'read')) tiles.push(tile('#audit', 'ประวัติการแก้ไข', 'AuditLog'));
    tiles.push(tile('#change-password', 'เปลี่ยนรหัสผ่าน', 'รหัสผ่านของฉัน'));

    UI.mount(
      UI.pageHeader('สวัสดี ' + name, term + ' · บทบาท: ' + (me.user.roles || []).join(', ')),
      flash ? UI.alert('info', flash) : null,
      h('div', { class: 'tiles' }, tiles));
  }

  RLP.router.add('home', { render: render });
})();
