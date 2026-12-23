/**
 * qbankImport.js — นำเข้าข้อสอบจากไฟล์ CSV หรือข้อความที่วาง (#qbank-import/<subjectId>)
 * ขั้นตอน: วาง/เลือกไฟล์ → ตรวจ (Server ตรวจทุกแถว ยังไม่บันทึก) → ยืนยัน → สร้างเฉพาะแถวที่ถูก (สถานะร่าง)
 * 1 แถว = 1 ข้อ, ครั้งละไม่เกิน 100 แถว
 * ไม่รับลิงก์ Google Sheet (Server อ่านไฟล์ได้ทุกไฟล์ของบัญชีโรงเรียน — เสี่ยงดึงไฟล์ที่ไม่ควรดึง)
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h, U = RLP.util, Q = RLP.qtypes;

  var MAX_ROWS = 100;
  var LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

  /** หัวคอลัมน์ที่ยอมรับ (อังกฤษตาม Template หรือไทย) */
  var HEADERS = {
    type: ['type', 'ประเภท'], stem: ['stem', 'โจทย์', 'คำถาม'], note: ['note', 'คำชี้แจง'],
    answer: ['answer', 'เฉลย', 'คำตอบ'], score: ['score', 'คะแนน'], partial: ['partial', 'คะแนนบางส่วน'],
    gradeLevel: ['gradeLevel', 'ชั้น', 'ระดับชั้น'], unit: ['unit', 'หน่วย'], lesson: ['lesson', 'บท', 'บทเรียน'],
    objectives: ['objectives', 'ตัวชี้วัด'], skill: ['skill', 'ทักษะ'], difficulty: ['difficulty', 'ความยาก'],
    bloom: ['bloom'], usage: ['usage', 'การใช้งาน'], explanation: ['explanation', 'อธิบายเฉลย']
  };
  var THAI_LETTERS = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ', 'ช', 'ซ'];
  LETTERS.forEach(function (L, i) { HEADERS[L] = [L, THAI_LETTERS[i], 'ตัวเลือก' + L]; });

  /** เซลล์จากไฟล์ที่ส่งออกจากระบบนี้: ตัด ' ที่ใส่กันสูตร Excel ออก */
  function unguard(s) { return /^'[=+\-@]/.test(s) ? s.substring(1) : s; }

  function render(params) {
    var subjectId = params[0];
    if (!subjectId) return RLP.router.go('qbank');
    UI.mount(UI.pageHeader('นำเข้าข้อสอบ'), UI.loading());
    RLP.api.call('qbank.list', { subjectId: subjectId, pageSize: 1 }).then(function (lst) {
      if (!lst.canEdit) {
        UI.mount(UI.pageHeader('นำเข้าข้อสอบ'), UI.alert('error', 'คุณไม่มีสิทธิ์เพิ่มข้อสอบในรายวิชานี้'));
        return;
      }
      draw(lst);
    }).catch(function (err) { UI.mount(UI.pageHeader('นำเข้าข้อสอบ'), UI.errorBox(err)); });
  }

  function draw(lst) {
    var s = lst.subject;
    var back = h('p', null, h('a', { href: '#qbank/' + encodeURIComponent(s.subjectId), text: '← กลับไปคลังข้อสอบ' }));
    var area = h('textarea', { rows: 10, class: 'mono', 'data-cyr': '1', spellcheck: 'false', placeholder:
      'คัดลอกตารางจาก Google Sheets หรือ Excel (รวมแถวหัวตาราง) แล้ววางที่นี่ หรือเลือกไฟล์ CSV ด้านบน' });
    var file = h('input', { type: 'file', accept: '.csv,.tsv,.txt,text/csv,text/plain' });
    var msg = h('div');
    var result = h('div');
    var checkBtn = h('button', { class: 'btn btn-primary', type: 'button', text: 'ตรวจข้อมูล' });

    file.addEventListener('change', function () {
      if (!file.files || !file.files[0]) return;
      if (file.files[0].size > 2 * 1024 * 1024) { UI.toast('ไฟล์ใหญ่เกิน 2 MB', 'error'); return; }
      U.readTextFile(file.files[0]).then(function (t) { area.value = t; UI.toast('อ่านไฟล์แล้ว กด "ตรวจข้อมูล"'); });
    });

    checkBtn.addEventListener('click', function () {
      UI.clear(msg); UI.clear(result);
      var table = U.parseTable(area.value);
      if (table.length < 2) { msg.appendChild(UI.alert('error', 'ไม่พบข้อมูล ต้องมีแถวหัวตาราง และข้อสอบอย่างน้อย 1 แถว')); return; }
      var m = U.mapRows(table, HEADERS, ['type', 'stem']);
      if (m.missing.length) {
        msg.appendChild(UI.alert('error', 'ไม่พบคอลัมน์: ' + m.missing.join(', ') + ' — แถวแรกต้องเป็นหัวตารางตามแม่แบบ'));
        return;
      }
      if (m.unknown.length) msg.appendChild(UI.alert('info', 'ไม่ใช้คอลัมน์: ' + m.unknown.join(', ')));
      if (m.rows.length > MAX_ROWS) {
        msg.appendChild(UI.alert('error', 'นำเข้าได้ครั้งละไม่เกิน ' + MAX_ROWS + ' ข้อ (ไฟล์นี้มี ' + m.rows.length + ' แถว) กรุณาแบ่งไฟล์'));
        return;
      }
      var rows = m.rows.map(function (r) {
        var o = {};
        Object.keys(r).forEach(function (k) { o[k] = unguard(r[k]); });
        return o;
      });
      UI.busy(checkBtn, RLP.api.call('qbank.import', { subjectId: s.subjectId, rows: rows }).then(function (d) {
        showResult(d, result, s);
      }).catch(function (err) { msg.appendChild(UI.errorBox(err)); }), 'กำลังตรวจ…');
    });

    UI.mount(
      UI.pageHeader('นำเข้าข้อสอบ', s.subjectCode + ' ' + s.nameTH),
      back,
      h('div', { class: 'card' },
        h('h2', { text: '1. เตรียมข้อมูล' }),
        h('ol', { class: 'steps' },
          h('li', null, 'ดาวน์โหลด ', h('a', { href: 'templates/questions_template.csv', download: 'questions_template.csv', text: 'แม่แบบข้อสอบ (CSV)' }),
            ' แล้วเปิดด้วย Google Sheets หรือ Excel'),
          h('li', { text: '1 แถว = 1 ข้อ ไม่เกิน ' + MAX_ROWS + ' ข้อต่อครั้ง ข้อที่นำเข้าจะเป็นสถานะ "ร่าง" ตรวจแล้วค่อยตั้งเป็นพร้อมใช้' }),
          h('li', { text: 'ตัวอักษรรัสเซียใช้ได้ปกติ ถ้าบันทึกจาก Excel ให้เลือก "CSV UTF-8" หรือคัดลอกตารางมาวางจะปลอดภัยที่สุด' })),
        guide()),
      h('div', { class: 'card' },
        h('h2', { text: '2. วางข้อมูลหรือเลือกไฟล์' }),
        UI.field('ไฟล์ CSV', file),
        h('div', { class: 'qe-toolbar' }, h('span'), RLP.cyr.toggleButton()),
        area,
        h('div', { class: 'actions' }, checkBtn),
        msg),
      result);
  }

  /** คำอธิบายคอลัมน์ (ย่อ) */
  function guide() {
    var rows = [
      ['type', 'MC (ปรนัย), MCM (หลายคำตอบ), TF (ถูก/ผิด), MATCH (จับคู่), FILL (เติมคำ), SHORT (ตอบสั้น), ORDER (เรียงลำดับ)'],
      ['stem', 'โจทย์ — ข้อเติมคำใช้ [[1]] [[2]] แทนช่องว่าง'],
      ['A–H', 'ตัวเลือก / ข้อจับคู่เขียน "ซ้าย = ขวา" (ตัวลวงเขียน "* = ขวา") / ข้อเรียงลำดับใส่ตามลำดับที่ถูก / ข้อถูกผิดเว้นว่างได้'],
      ['answer', 'MC: B · MCM: A,C · TF: T หรือ F · FILL: 1=иду|хожу; 2=сегодня · SHORT: Москва|в Москве · MATCH/ORDER: เว้นว่าง'],
      ['score', 'คะแนนเต็มของข้อ (ว่าง = 1)'],
      ['partial', 'Y = ให้คะแนนบางส่วน (จับคู่เป็น Y อยู่แล้ว)'],
      ['objectives', 'รหัสตัวชี้วัดของภาคเรียนปัจจุบัน คั่นด้วย ,'],
      ['skill / bloom / usage', 'ฟัง พูด อ่าน เขียน ไวยากรณ์ คำศัพท์ / จำ เข้าใจ นำไปใช้ วิเคราะห์ / ฝึกหัด หรือ ทางการ'],
      ['difficulty', '1–5 (ว่าง = 3)']
    ];
    return h('details', null, h('summary', { text: 'วิธีกรอกแต่ละคอลัมน์' }),
      UI.table([{ label: 'คอลัมน์', class: 'mono', get: function (r) { return r[0]; } }, { label: 'วิธีกรอก', get: function (r) { return r[1]; } }], rows));
  }

  function showResult(d, box, s) {
    UI.clear(box);
    var sum = d.summary;
    var idem = RLP.api.newIdemKey();
    var commitBtn = d.canCommit ? h('button', { class: 'btn btn-primary', type: 'button',
      text: 'นำเข้า ' + sum.ok + ' ข้อที่ถูกต้อง (สถานะร่าง)' }) : null;
    if (commitBtn) commitBtn.addEventListener('click', function () {
      UI.busy(commitBtn, RLP.api.call('qbank.importCommit', { validationId: d.validationId }, { idemKey: idem }).then(function (r) {
        RLP.router.go('qbank/' + encodeURIComponent(s.subjectId), 'นำเข้าแล้ว ' + r.created + ' ข้อ (สถานะร่าง)' +
          (r.skipped ? ' ข้าม ' + r.skipped + ' แถวที่ผิด' : ''));
      }).catch(function (err) { box.insertBefore(UI.errorBox(err), box.firstChild); }), 'กำลังนำเข้า…');
    });
    var cols = [
      { label: 'แถว', get: function (r) { return String(r.line); } },
      { label: 'ผล', get: function (r) { return r.ok ? UI.badge('ถูกต้อง', 'ok') : UI.badge('ผิด', 'error'); } },
      { label: 'ประเภท', get: function (r) { return r.type ? Q.typeLabel(r.type, true) : '-'; } },
      { label: 'โจทย์', get: function (r) { return h('span', { lang: 'ru', text: r.stemText || '-' }); } },
      { label: 'คะแนน', get: function (r) { return String(r.score); } },
      { label: 'หมายเหตุ', get: function (r) {
        return h('div', null,
          (r.errors || []).map(function (e) { return h('div', { class: 'text-error small', text: '✕ ' + e }); }),
          (r.warnings || []).map(function (w) { return h('div', { class: 'small', text: '⚠ ' + w }); }));
      } }
    ];
    UI.append(box, h('div', { class: 'card' },
      h('h2', { text: '3. ผลการตรวจ' }),
      UI.alert(sum.error ? 'warn' : 'ok', 'ทั้งหมด ' + sum.total + ' แถว · ถูกต้อง ' + sum.ok + ' · ผิด ' + sum.error +
        (sum.warn ? ' · มีคำเตือน ' + sum.warn : '') + (sum.error ? ' — แถวที่ผิดจะไม่ถูกนำเข้า แก้ในไฟล์แล้วตรวจใหม่ได้' : '')),
      UI.table(cols, d.rows),
      h('div', { class: 'actions' }, commitBtn,
        h('span', { class: 'muted small', text: 'ผลการตรวจใช้ได้ 30 นาที ยังไม่มีอะไรถูกบันทึกจนกว่าจะกดนำเข้า' }))));
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  RLP.router.add('qbank-import', { render: render, staffOnly: true, perm: 'exam.edit', mode: 'write' });
})();
