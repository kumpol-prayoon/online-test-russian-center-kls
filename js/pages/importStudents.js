/**
 * importStudents.js — นำเข้านักเรียนเข้ากลุ่ม (#import/<groupId>)
 * ขั้นตอน: วางข้อมูล/เลือกไฟล์ CSV → ตรวจ (Server) → ยืนยัน → พิมพ์ใบแจกรหัสผ่าน
 *
 * สำคัญเรื่องเลข 0 นำหน้า:
 *  - หน้าเว็บอ่านทุกค่าเป็น "ข้อความ" ไม่แปลงเป็นตัวเลข
 *  - ถ้าเปิด CSV ด้วย Excel ก่อน Excel อาจตัด 0 ทิ้ง (00123 → 123) ระบบจะแจ้งว่าไม่ครบ 5 หลัก
 *    วิธีที่ปลอดภัยที่สุด: คัดลอกจาก Google Sheets/Excel แล้ววางในช่อง
 * ไม่รับลิงก์ Google Sheet (เหตุผลด้านความปลอดภัย: Server อ่านไฟล์ได้ทุกไฟล์ของบัญชีโรงเรียน)
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h, U = RLP.util;

  var HEADERS = {
    studentCode: ['รหัสนักเรียน', 'เลขประจำตัว', 'เลขประจำตัวนักเรียน', 'รหัส', 'studentcode', 'studentid', 'id'],
    prefix: ['คำนำหน้า', 'คำนำหน้าชื่อ', 'prefix', 'title'],
    firstName: ['ชื่อ', 'firstname', 'name'],
    lastName: ['นามสกุล', 'lastname', 'surname'],
    gradeLevel: ['ชั้น', 'ระดับชั้น', 'grade', 'gradelevel'],
    room: ['ห้อง', 'room'],
    classNo: ['เลขที่', 'no', 'classno', 'number'],
    program: ['แผนการเรียน', 'สายการเรียน', 'แผน', 'program']
  };
  var REQUIRED = ['studentCode', 'firstName', 'lastName', 'gradeLevel', 'room'];
  var LABELS = { studentCode: 'รหัสนักเรียน', firstName: 'ชื่อ', lastName: 'นามสกุล', gradeLevel: 'ชั้น', room: 'ห้อง' };

  function render(params) {
    var groupId = params[0];
    var state = { rows: [], batches: [], committed: false };
    var back = h('p', null, h('a', { href: '#group/' + encodeURIComponent(groupId), text: '← กลับไปที่กลุ่มเรียน' }));
    var area = h('textarea', { rows: 10, class: 'mono', placeholder:
      'คัดลอกตารางจาก Google Sheets หรือ Excel (รวมแถวหัวตาราง) แล้ววางที่นี่\n' +
      'รหัสนักเรียน\tคำนำหน้า\tชื่อ\tนามสกุล\tชั้น\tห้อง\tเลขที่\tแผนการเรียน' });
    var file = h('input', { type: 'file', accept: '.csv,.tsv,.txt,text/csv,text/plain' });
    var parseMsg = h('div');
    var preview = h('div');
    var checkBtn = h('button', { class: 'btn btn-primary', type: 'button', text: 'ตรวจข้อมูล' });

    file.addEventListener('change', function () {
      if (!file.files || !file.files[0]) return;
      if (file.files[0].size > 2 * 1024 * 1024) { UI.toast('ไฟล์ใหญ่เกิน 2 MB', 'error'); return; }
      U.readTextFile(file.files[0]).then(function (t) { area.value = t; UI.toast('อ่านไฟล์แล้ว กด "ตรวจข้อมูล"'); });
    });

    checkBtn.addEventListener('click', function () {
      UI.clear(parseMsg); UI.clear(preview);
      var table = U.parseTable(area.value);
      if (table.length < 2) { parseMsg.appendChild(UI.alert('error', 'ไม่พบข้อมูล ต้องมีแถวหัวตาราง และนักเรียนอย่างน้อย 1 แถว')); return; }
      var m = U.mapRows(table, HEADERS, REQUIRED);
      if (m.missing.length) {
        parseMsg.appendChild(UI.alert('error', 'ไม่พบคอลัมน์: ' + m.missing.map(function (f) { return LABELS[f] || f; }).join(', ') +
          ' — ตรวจว่าแถวแรกเป็นหัวตารางตามแม่แบบ'));
        return;
      }
      if (m.unknown.length) parseMsg.appendChild(UI.alert('info', 'ไม่ใช้คอลัมน์: ' + m.unknown.join(', ')));
      if (m.rows.length > 500) { parseMsg.appendChild(UI.alert('error', 'นำเข้าได้ครั้งละไม่เกิน 500 คน')); return; }
      state.rows = m.rows;
      validateAll(groupId, state, preview, checkBtn);
    });

    UI.mount(back, UI.pageHeader('นำเข้านักเรียน', 'นักเรียนที่มีบัญชีอยู่แล้วจะถูกเพิ่มเข้ากลุ่มโดยไม่สร้างบัญชีใหม่'),
      h('div', { class: 'card' },
        h('ol', { class: 'steps' },
          h('li', null, 'ดาวน์โหลด ', h('a', { href: 'templates/students_template.csv', download: 'students_template.csv', text: 'แม่แบบรายชื่อนักเรียน' }),
            ' หรือใช้ตารางเดิมที่มีหัวคอลัมน์ รหัสนักเรียน, คำนำหน้า, ชื่อ, นามสกุล, ชั้น, ห้อง, เลขที่, แผนการเรียน'),
          h('li', { text: 'คัดลอกตาราง (รวมหัวตาราง) จาก Google Sheets/Excel มาวาง หรือเลือกไฟล์ CSV' }),
          h('li', { text: 'กด "ตรวจข้อมูล" ดูผล แล้วกด "ยืนยันนำเข้า"' })),
        UI.alert('info', 'รหัสนักเรียนต้องมี 5 หลัก ถ้ามี 4 หลักระบบเติม 0 ข้างหน้าให้ ไม่ตัดเลข 0 ทิ้ง ' +
          '(ถ้าเปิดไฟล์ CSV ด้วย Excel ก่อน Excel อาจตัด 0 ออก แนะนำให้คัดลอกแล้ววางแทน)'),
        UI.field('วางข้อมูล', area),
        UI.field('หรือเลือกไฟล์ CSV', file),
        h('div', { class: 'actions' }, checkBtn)),
      parseMsg, preview);
  }

  /** ส่งตรวจทีละชุด (ชุดละ 50) แล้วแสดงผลรวม */
  function validateAll(groupId, state, preview, btn) {
    var batches = U.chunk(state.rows, RLP.config.MAX_IMPORT_ROWS_PER_CALL);
    var results = [];
    var p = Promise.resolve();
    batches.forEach(function (rows, i) {
      p = p.then(function () {
        btn.textContent = 'กำลังตรวจ ชุดที่ ' + (i + 1) + '/' + batches.length + '…';
        return RLP.api.call('users.students.validate', { groupId: groupId, rows: rows }).then(function (d) {
          d.offset = i * RLP.config.MAX_IMPORT_ROWS_PER_CALL;
          results.push(d);
        });
      });
    });
    btn.disabled = true;
    p.then(function () {
      state.batches = results;
      showPreview(groupId, state, preview);
    }).catch(function (err) {
      preview.appendChild(UI.errorBox(err));
    }).finally(function () { btn.disabled = false; btn.textContent = 'ตรวจข้อมูล'; });
  }

  function showPreview(groupId, state, preview) {
    UI.clear(preview);
    var sum = { total: 0, create: 0, enroll: 0, skip: 0, error: 0 };
    var rows = [];
    // รหัสซ้ำข้ามชุด (Server ตรวจได้เฉพาะภายในชุด)
    var seen = {};
    state.batches.forEach(function (b) {
      Object.keys(sum).forEach(function (k) { sum[k] += b.summary[k] || 0; });
      b.rows.forEach(function (r) {
        r.line = b.offset + r.rowNo;
        if (r.studentCode && seen[r.studentCode] && r.action !== 'ERROR') {
          r.errors = (r.errors || []).concat(['รหัสซ้ำกับแถวที่ ' + seen[r.studentCode]]);
          r.action = 'ERROR'; sum.error++;
        }
        if (r.studentCode) seen[r.studentCode] = seen[r.studentCode] || r.line;
        rows.push(r);
      });
    });
    var ACTION = { CREATE: ['สร้างบัญชีใหม่', 'ok'], ENROLL: ['มีบัญชีแล้ว เพิ่มเข้ากลุ่ม', 'info'], SKIP: ['อยู่ในกลุ่มแล้ว', 'gray'], ERROR: ['ผิดพลาด', 'error'] };
    var errRows = rows.filter(function (r) { return r.action === 'ERROR'; });
    var showRows = errRows.length ? errRows.concat(rows.filter(function (r) { return r.action !== 'ERROR'; })) : rows;
    var table = UI.table([
      { label: 'แถว', get: function (r) { return String(r.line); } },
      { label: 'รหัส', class: 'mono', get: function (r) { return r.studentCode; } },
      { label: 'ชื่อ-นามสกุล', get: function (r) { return U.fullName(r); } },
      { label: 'ห้อง/เลขที่', get: function (r) { return (r.gradeLevel || '') + '/' + (r.room || '') + (r.classNo ? ' เลขที่ ' + r.classNo : ''); } },
      { label: 'ผล', get: function (r) { var a = ACTION[r.action] || [r.action, 'gray']; return UI.badge(a[0], a[1]); } },
      { label: 'หมายเหตุ', get: function (r) {
        return h('div', null, (r.errors || []).map(function (e) { return h('div', { class: 'text-error', text: e }); }),
          (r.warnings || []).map(function (w) { return h('div', { class: 'muted', text: w }); }));
      } }
    ], showRows);

    var canCommit = sum.error === 0 && sum.create + sum.enroll > 0;
    var commitBtn = h('button', { class: 'btn btn-primary', type: 'button', text: 'ยืนยันนำเข้า', disabled: !canCommit });
    commitBtn.addEventListener('click', function () { commitAll(groupId, state, commitBtn); });

    preview.appendChild(h('div', { class: 'card' },
      h('h2', { text: 'ผลการตรวจ' }),
      h('p', null, 'ทั้งหมด ' + sum.total + ' คน · สร้างบัญชีใหม่ ' + sum.create + ' · เพิ่มเข้ากลุ่ม ' + sum.enroll +
        ' · อยู่แล้ว ' + sum.skip + ' · ', h('strong', { class: sum.error ? 'text-error' : '', text: 'ผิดพลาด ' + sum.error })),
      sum.error ? UI.alert('error', 'มีแถวที่ผิด กรุณาแก้ในตารางต้นฉบับ วางใหม่ แล้วกดตรวจอีกครั้ง (ยังไม่มีการบันทึกใดๆ)') : null,
      !sum.error && !canCommit ? UI.alert('info', 'ไม่มีรายการที่ต้องบันทึก') : null,
      table,
      h('div', { class: 'actions' }, commitBtn),
      h('p', { class: 'muted small', text: 'ผลตรวจใช้ได้ 30 นาที ถ้าเกินเวลาให้กดตรวจใหม่' })));
  }

  /** ยืนยันทีละชุด ใช้ idemKey ผูกกับ validationId (กดซ้ำ/เน็ตหลุด ไม่สร้างบัญชีซ้ำ) */
  function commitAll(groupId, state, btn) {
    if (state.committed) return;
    state.creds = state.creds || [];
    state.created = state.created || 0;
    state.enrolled = state.enrolled || 0;
    var p = Promise.resolve();
    var batches = state.batches.filter(function (b) { return b.canCommit; });
    batches.forEach(function (b, i) {
      p = p.then(function () {
        btn.textContent = 'กำลังบันทึก ชุดที่ ' + (i + 1) + '/' + batches.length + '…';
        return RLP.api.call('users.students.commit', { validationId: b.validationId }, { idemKey: 'imp-' + b.validationId })
          .then(function (d) {
            b.canCommit = false; // ชุดนี้เสร็จแล้ว ไม่ส่งซ้ำ
            state.created += d.summary ? d.summary.created : 0;
            state.enrolled += d.summary ? d.summary.enrolledExisting : 0;
            if (d.credentials) state.creds = state.creds.concat(d.credentials);
          });
      });
    });
    btn.disabled = true;
    p.then(function () {
      state.committed = true;
      if (state.creds.length) {
        RLP.state.credentials = { title: 'รหัสผ่านเริ่มต้น — นำเข้า ' + U.thaiDateTime(new Date().toISOString()), items: state.creds, createdAt: new Date(), groupId: groupId };
        RLP.router.go('credentials', 'นำเข้าแล้ว: สร้างบัญชีใหม่ ' + state.created + ' คน, เพิ่มเข้ากลุ่ม ' + state.enrolled + ' คน');
      } else {
        RLP.router.go('group/' + groupId, 'นำเข้าแล้ว: เพิ่มเข้ากลุ่ม ' + state.enrolled + ' คน');
      }
    }).catch(function (err) {
      UI.toast(err.message, 'error');
      btn.disabled = false; btn.textContent = 'ลองบันทึกต่อ';
      // ชุดที่สำเร็จแล้วจะไม่ถูกส่งซ้ำ ชุดที่ล้มเหลวกดลองใหม่ได้ (ใช้ idemKey เดิม)
      if (state.creds.length) RLP.state.credentials = { title: 'รหัสผ่านเริ่มต้น (บางส่วน)', items: state.creds, createdAt: new Date(), groupId: groupId };
    });
  }

  RLP.router.add('import', { render: render, staffOnly: true, perm: 'student.import', mode: 'write' });
})();
