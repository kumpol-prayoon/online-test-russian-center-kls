/**
 * objectives.js — ตัวชี้วัดของรายวิชาในภาคเรียน (#objectives หรือ #objectives/<subjectId>)
 * ครูแก้ได้เฉพาะวิชาที่ตนสอน (Server ตรวจ) หัวหน้ากลุ่มสาระดูได้อย่างเดียว
 * ไม่มีการลบ: ปิดใช้แทน และต้องระบุเหตุผล
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h, U = RLP.util, S = RLP.session;

  var HEADERS = {
    code: ['รหัส', 'รหัสตัวชี้วัด', 'ตัวชี้วัด', 'code'],
    description: ['คำอธิบาย', 'รายละเอียด', 'ผลการเรียนรู้', 'description'],
    passPercent: ['เกณฑ์ผ่าน', 'เกณฑ์ผ่าน(%)', 'ร้อยละผ่าน', 'pass', 'passpercent'],
    maxScore: ['คะแนนเต็ม', 'maxscore', 'score']
  };

  function render(params) {
    UI.mount(UI.pageHeader('ตัวชี้วัด'), UI.loading());
    RLP.api.call('admin.subjects.list', {}).then(function (d) {
      var subjects = d.items.filter(function (s) { return s.status === 'ACTIVE'; });
      if (!subjects.length) {
        UI.mount(UI.pageHeader('ตัวชี้วัด'), UI.alert('info', 'ยังไม่มีรายวิชา ผู้ดูแลระบบต้องเพิ่มรายวิชาก่อน'));
        return;
      }
      var subjectId = params[0] && subjects.some(function (s) { return s.subjectId === params[0]; }) ? params[0] : subjects[0].subjectId;
      var sel = UI.select('subjectId', subjects.map(function (s) { return { value: s.subjectId, label: s.subjectCode + ' ' + s.nameTH }; }), subjectId);
      sel.addEventListener('change', function () { RLP.router.go('objectives/' + sel.value); });
      var body = h('div', null, UI.loading());
      UI.mount(UI.pageHeader('ตัวชี้วัด', 'แยกตามรายวิชาและภาคเรียน'), h('div', { class: 'card' }, UI.field('รายวิชา', sel)), body);
      loadList(subjectId, subjects.filter(function (s) { return s.subjectId === subjectId; })[0], body);
    }).catch(function (err) { UI.mount(UI.pageHeader('ตัวชี้วัด'), UI.errorBox(err)); });
  }

  function loadList(subjectId, subject, body) {
    RLP.api.call('objectives.list', { subjectId: subjectId }).then(function (d) {
      var canWrite = S.can('objective.manage', 'write');
      UI.clear(body);
      var cols = [
        { label: 'รหัส', class: 'mono', get: function (o) { return o.code; } },
        { label: 'คำอธิบาย', get: function (o) { return o.description; } },
        { label: 'เกณฑ์ผ่าน', get: function (o) { return (o.passPercent === null ? '-' : o.passPercent) + '%'; } },
        { label: 'คะแนนเต็ม', get: function (o) { return o.maxScore === null || o.maxScore === '' ? '-' : String(o.maxScore); } },
        { label: 'สถานะ', get: function (o) { return o.status === 'ACTIVE' ? UI.badge('ใช้งาน', 'ok') : UI.badge('ปิดใช้', 'gray'); } }
      ];
      if (canWrite) cols.push({ label: '', get: function (o) {
        return h('span', { class: 'row-actions' },
          h('button', { class: 'btn btn-small', type: 'button', text: 'แก้ไข', onclick: function () { openForm(d, o); } }),
          h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: o.status === 'ACTIVE' ? 'ปิดใช้' : 'เปิดใช้',
            onclick: function () { toggle(o); } }));
      } });
      UI.append(body, h('div', { class: 'card' },
        UI.pageHeader((subject ? subject.subjectCode + ' ' + subject.nameTH : '') , 'ภาคเรียน ' + d.termId + ' · ' + d.objectives.length + ' ตัวชี้วัด',
          canWrite ? [
            h('button', { class: 'btn btn-primary', type: 'button', text: '+ เพิ่มตัวชี้วัด', onclick: function () { openForm(d, null); } }),
            h('button', { class: 'btn', type: 'button', text: 'นำเข้าจากตาราง', onclick: function () { openImport(d); } })
          ] : null),
        UI.table(cols, d.objectives, 'ยังไม่มีตัวชี้วัดในวิชานี้')));
    }).catch(function (err) { UI.clear(body); body.appendChild(UI.errorBox(err)); });
  }

  function openForm(d, o) {
    var code = h('input', { name: 'code', maxlength: 30, value: o ? o.code : '', placeholder: 'เช่น ต1.1 ม.4/1' });
    var desc = h('textarea', { name: 'description', rows: 3, maxlength: 500 });
    desc.value = o ? o.description : '';
    var pass = h('input', { name: 'passPercent', type: 'number', min: 0, max: 100, step: 'any', value: o && o.passPercent !== null ? o.passPercent : 60 });
    var max = h('input', { name: 'maxScore', type: 'number', min: 0, max: 1000, step: 'any', value: o && o.maxScore !== null ? o.maxScore : '' });
    var form = h('form', { novalidate: true }, UI.field('รหัสตัวชี้วัด', code), UI.field('คำอธิบาย', desc),
      UI.field('เกณฑ์ผ่าน (%)', pass, 'ค่าเริ่มต้น 60%'), UI.field('คะแนนเต็ม (ถ้ามี)', max));
    var msg = h('div');
    UI.modal(o ? 'แก้ไขตัวชี้วัด' : 'เพิ่มตัวชี้วัด', [msg, form], [
      { text: 'ยกเลิก', kind: 'btn-ghost' },
      { text: 'บันทึก', kind: 'btn-primary', onClick: function (close) {
        var p = { subjectId: d.subjectId, termId: d.termId, code: code.value.trim(), description: desc.value.trim() };
        if (pass.value !== '') p.passPercent = Number(pass.value);
        if (max.value !== '') p.maxScore = Number(max.value);
        if (o) { p.objectiveId = o.objectiveId; p.sortOrder = o.sortOrder === null ? undefined : o.sortOrder; }
        UI.clear(msg);
        RLP.api.call('objectives.save', p).then(function () { close(); UI.toast('บันทึกแล้ว'); RLP.router.render(); })
          .catch(function (err) { msg.appendChild(UI.errorBox(err)); UI.showFieldErrors(form, err); });
      } }
    ]);
  }

  function toggle(o) {
    var to = o.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    UI.askReason((to === 'DISABLED' ? 'ปิดใช้' : 'เปิดใช้') + 'ตัวชี้วัด ' + o.code).then(function (reason) {
      if (!reason) return;
      RLP.api.call('objectives.setStatus', { objectiveId: o.objectiveId, status: to, reason: reason })
        .then(function () { UI.toast('บันทึกแล้ว'); RLP.router.render(); })
        .catch(function (err) { UI.toast(err.message, 'error'); });
    });
  }

  /** นำเข้า: วางตาราง → ตรวจ (validateOnly) → บันทึก */
  function openImport(d) {
    var area = h('textarea', { rows: 8, class: 'mono', placeholder: 'รหัส\tคำอธิบาย\tเกณฑ์ผ่าน\tคะแนนเต็ม\nต1.1\tฟังและปฏิบัติตามคำสั่ง\t60\t10' });
    var file = h('input', { type: 'file', accept: '.csv,.tsv,.txt,text/csv,text/plain' });
    file.addEventListener('change', function () {
      if (file.files && file.files[0]) U.readTextFile(file.files[0]).then(function (t) { area.value = t; });
    });
    var out = h('div');
    var rows = null;
    var m = UI.modal('นำเข้าตัวชี้วัด', [
      h('p', null, 'คัดลอกตาราง (รวมหัวตาราง) มาวาง หรือเลือกไฟล์ CSV · ',
        h('a', { href: 'templates/objectives_template.csv', download: 'objectives_template.csv', text: 'ดาวน์โหลดแม่แบบ' })),
      UI.alert('info', 'รหัสที่มีอยู่แล้วจะถูกปรับปรุง รหัสใหม่จะถูกเพิ่ม ไม่มีการลบ'),
      area, file, out
    ], [
      { text: 'ปิด', kind: 'btn-ghost' },
      { text: 'ตรวจข้อมูล', kind: '', onClick: function () { check(); } },
      { text: 'บันทึก', kind: 'btn-primary', onClick: function (close) {
        if (!rows) { UI.toast('กรุณากด "ตรวจข้อมูล" ก่อน', 'error'); return; }
        RLP.api.call('objectives.import', { subjectId: d.subjectId, termId: d.termId, rows: rows }).then(function (r) {
          close(); UI.toast('นำเข้าแล้ว: เพิ่ม ' + r.summary.create + ' ปรับปรุง ' + r.summary.update); RLP.router.render();
        }).catch(function (err) { UI.clear(out); out.appendChild(UI.errorBox(err)); });
      } }
    ]);
    function check() {
      rows = null;
      UI.clear(out);
      var m2 = U.mapRows(U.parseTable(area.value), HEADERS, ['code', 'description']);
      if (m2.missing.length) { out.appendChild(UI.alert('error', 'ต้องมีคอลัมน์ รหัส และ คำอธิบาย ในแถวแรก')); return; }
      if (!m2.rows.length) { out.appendChild(UI.alert('error', 'ไม่พบข้อมูล')); return; }
      if (m2.rows.length > 100) { out.appendChild(UI.alert('error', 'นำเข้าได้ครั้งละไม่เกิน 100 แถว')); return; }
      out.appendChild(UI.loading('กำลังตรวจ…'));
      RLP.api.call('objectives.import', { subjectId: d.subjectId, termId: d.termId, rows: m2.rows, validateOnly: true }).then(function (r) {
        UI.clear(out);
        var A = { CREATE: ['เพิ่มใหม่', 'ok'], UPDATE: ['ปรับปรุง', 'info'], ERROR: ['ผิดพลาด', 'error'] };
        out.appendChild(h('p', { text: 'เพิ่ม ' + r.summary.create + ' · ปรับปรุง ' + r.summary.update + ' · ผิดพลาด ' + r.summary.error }));
        out.appendChild(UI.table([
          { label: 'แถว', get: function (x) { return String(x.line); } },
          { label: 'รหัส', get: function (x) { return x.code; } },
          { label: 'คำอธิบาย', get: function (x) { return x.description; } },
          { label: 'ผ่าน', get: function (x) { return x.passPercent === null || isNaN(x.passPercent) ? '' : x.passPercent + '%'; } },
          { label: 'ผล', get: function (x) { return UI.badge(A[x.action][0], A[x.action][1]); } },
          { label: 'หมายเหตุ', get: function (x) { return x.errors.join(', '); } }
        ], r.rows));
        if (!r.summary.error) rows = m2.rows;
        else out.appendChild(UI.alert('error', 'แก้แถวที่ผิดแล้วตรวจใหม่ ยังไม่มีการบันทึก'));
      }).catch(function (err) { UI.clear(out); out.appendChild(UI.errorBox(err)); });
    }
    return m;
  }

  RLP.router.add('objectives', { render: render, staffOnly: true, perm: 'objective.manage' });
})();
