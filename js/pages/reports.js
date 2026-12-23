/**
 * reports.js — รายงาน / ส่งออกคะแนน (Prompt 10, Phase 2)
 *   #reports   เลือกภาคเรียน + วิชา (+ กลุ่ม) → รอบสอบพร้อมสถิติ → ส่งออก CSV รายรอบ หรือสมุดคะแนนหลายรอบ
 *
 * RLP.reports.openRoundExport(assignmentId, title) — กล่องส่งออก CSV รายรอบ (ใช้จากหน้าคะแนนด้วย)
 *
 * Server ตรวจสิทธิ์และคำนวณทุกตัวเลข หน้านี้สร้างไฟล์ CSV จากแถวที่ได้รับเท่านั้น
 * ไฟล์มีบรรทัดสรุปยอดท้ายไฟล์ และหน้าจอแสดงยอดเดียวกันให้ตรวจ (จำนวนคน, ผลรวมคะแนน, รหัสตรวจสอบ)
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h;
  var PHASE = { UPCOMING: ['ยังไม่เปิด', 'gray'], OPEN: ['กำลังสอบ', 'ok'], CLOSED: ['ปิดแล้ว', 'info'], CANCELLED: ['ยกเลิก', 'error'] };
  var st = { termId: '', subjectId: '', groupId: '', examType: '', from: '', to: '', filters: null, list: null, picked: {} };

  function dash(v) { return v === null || v === undefined || v === '' ? '-' : String(v); }
  function typeLabel(t) { return RLP.exams && RLP.exams.typeLabel ? RLP.exams.typeLabel(t) : t; }

  /* ============================ กล่องส่งออกรายรอบ ============================ */

  function openRoundExport(assignmentId, title, groupId) {
    var withItems = h('input', { type: 'checkbox' });
    var withObj = h('input', { type: 'checkbox' });
    var box = h('div');
    var m = UI.modal('ส่งออกคะแนนเป็น CSV', [
      h('p', { text: title || '' }),
      h('p', { class: 'small muted', text: 'ไฟล์มี 1 แถวต่อนักเรียน: รหัส ชื่อ กลุ่ม เลขที่ สถานะ คะแนน ร้อยละ ผ่าน/ไม่ผ่าน และบรรทัดสรุปยอดท้ายไฟล์' }),
      h('details', { class: 'advanced' }, h('summary', { text: 'ตัวเลือกเพิ่มเติม' }),
        h('label', { class: 'check' }, withItems, 'รวมคะแนนรายข้อ'),
        h('label', { class: 'check' }, withObj, 'รวมผลรายจุดประสงค์ (ร้อยละ + จุดประสงค์ที่ไม่ผ่าน)')),
      box
    ], [
      { text: 'ปิด', kind: 'btn-ghost' },
      { text: 'ดาวน์โหลด', kind: 'btn-primary', onClick: function () {
        var btn = m.footer.querySelector('.btn-primary');
        UI.clear(box);
        var p = { assignmentId: assignmentId, items: withItems.checked, objectives: withObj.checked };
        if (groupId) p.groupId = groupId;
        UI.busy(btn, RLP.api.call('export.round', p).then(function (r) {
          RLP.csv.download(r.fileName, r.columns, r.rows, r.summaryRows, r.textCols);
          box.appendChild(doneBox(r.counts.students + ' คน (ตรวจแล้ว ' + r.counts.graded + ', รอตรวจ ' + r.counts.pending +
            ', ไม่ได้สอบ ' + r.counts.none + ')', r.stats.sum, r.checksum, r.released));
          if (withObj.checked && !r.objectiveCount) box.appendChild(UI.alert('warn', 'ข้อสอบรอบนี้ยังไม่ได้ผูกจุดประสงค์ ไฟล์จึงไม่มีคอลัมน์จุดประสงค์'));
        }).catch(function (e) { box.appendChild(UI.errorBox(e)); }), 'กำลังเตรียมไฟล์…');
      } }
    ]);
  }

  /** ยอดที่ต้องตรงกับบรรทัดสรุปท้ายไฟล์ */
  function doneBox(people, sum, checksum, released) {
    return h('div', { class: 'alert alert-ok export-done' },
      h('strong', { text: 'ดาวน์โหลดแล้ว — ตรวจยอดกับบรรทัดสรุปท้ายไฟล์' }),
      h('div', { text: 'นักเรียน ' + people }),
      sum !== null && sum !== undefined ? h('div', { text: 'ผลรวมคะแนน ' + sum }) : null,
      h('div', null, 'รหัสตรวจสอบ ', h('span', { class: 'mono', text: checksum })),
      released === false ? h('div', { class: 'small', text: 'คะแนนรอบนี้ยังไม่เผยแพร่ให้นักเรียน' }) : null);
  }

  /* ============================ #reports ============================ */

  function render() {
    UI.mount(UI.pageHeader('รายงาน / ส่งออกคะแนน'), UI.loading('กำลังโหลด…'));
    loadFilters(st.termId);
  }

  function loadFilters(termId) {
    RLP.api.call('report.filters', termId ? { termId: termId } : {}).then(function (f) {
      st.filters = f;
      st.termId = f.termId;
      if (!f.subjects.some(function (s) { return s.subjectId === st.subjectId; })) st.subjectId = f.subjects.length ? f.subjects[0].subjectId : '';
      if (!f.groups.some(function (g) { return g.groupId === st.groupId && g.subjectId === st.subjectId; })) st.groupId = '';
      st.list = null; st.picked = {};
      draw();
      if (st.subjectId) loadRounds();
    }).catch(function (err) { UI.mount(UI.pageHeader('รายงาน / ส่งออกคะแนน'), UI.errorBox(err)); });
  }

  var listBox = null;

  function draw() {
    var f = st.filters;
    var term = UI.select('termId', f.terms.map(function (t) { return { value: t.termId, label: t.label + (t.isCurrent ? ' (ปัจจุบัน)' : '') }; }), st.termId);
    term.onchange = function () { st.termId = term.value; UI.clear(listBox).appendChild(UI.loading('กำลังโหลด…')); loadFilters(st.termId); };
    var subj = UI.select('subjectId', f.subjects.map(function (s) { return { value: s.subjectId, label: s.subjectCode + ' ' + s.nameTH }; }), st.subjectId);
    var groups = f.groups.filter(function (g) { return g.subjectId === st.subjectId; });
    var grp = UI.select('groupId', [{ value: '', label: 'ทุกกลุ่ม' }].concat(groups.map(function (g) { return { value: g.groupId, label: g.groupName }; })), st.groupId);
    subj.onchange = function () { st.subjectId = subj.value; st.groupId = ''; st.picked = {}; draw(); loadRounds(); };
    grp.onchange = function () { st.groupId = grp.value; st.picked = {}; loadRounds(); };
    var type = UI.select('examType', [{ value: '', label: 'ทุกประเภท' }].concat(f.examTypes.map(function (t) { return { value: t, label: typeLabel(t) }; })), st.examType);
    var from = h('input', { type: 'date', name: 'from', value: st.from });
    var to = h('input', { type: 'date', name: 'to', value: st.to });
    var apply = h('button', { class: 'btn btn-small', type: 'button', text: 'ใช้ตัวกรอง', onclick: function () {
      st.examType = type.value; st.from = from.value; st.to = to.value; st.picked = {}; loadRounds();
    } });
    listBox = h('div');
    var body = !f.subjects.length
      ? UI.alert('info', 'ภาคเรียนนี้ยังไม่มีวิชาที่คุณมีสิทธิ์ดูรายงาน')
      : h('div', { class: 'card report-filters' },
        h('div', { class: 'grid-2' }, UI.field('ภาคเรียน', term), UI.field('รายวิชา', subj), UI.field('กลุ่มเรียน', grp)),
        h('details', { class: 'advanced', open: (st.examType || st.from || st.to) ? true : null },
          h('summary', { text: 'ตัวกรองเพิ่มเติม (ประเภทการสอบ / ช่วงวันที่)' }),
          h('div', { class: 'grid-2' }, UI.field('ประเภทการสอบ', type), UI.field('เปิดสอบตั้งแต่', from), UI.field('ถึง', to)), apply));
    UI.mount(UI.pageHeader('รายงาน / ส่งออกคะแนน', 'คะแนนและสถิติของแต่ละรอบสอบ · ส่งออก CSV เปิดด้วย Excel/Google Sheets ได้'),
      body, listBox);
  }

  function loadRounds() {
    if (!listBox) return;
    UI.clear(listBox).appendChild(UI.loading('กำลังโหลดรอบสอบ…'));
    var p = { termId: st.termId, subjectId: st.subjectId };
    ['groupId', 'examType', 'from', 'to'].forEach(function (k) { if (st[k]) p[k] = st[k]; });
    RLP.api.call('report.rounds', p).then(function (d) { st.list = d; drawRounds(); })
      .catch(function (err) { UI.clear(listBox).appendChild(UI.errorBox(err)); });
  }

  function drawRounds() {
    var d = st.list;
    UI.clear(listBox);
    var pickedIds = function () { return d.items.filter(function (x) { return st.picked[x.assignmentId]; }).map(function (x) { return x.assignmentId; }); };
    var bookBtn = h('button', { class: 'btn btn-primary', type: 'button' });
    var refreshBook = function () {
      var n = pickedIds().length;
      bookBtn.textContent = n ? 'ส่งออกสมุดคะแนน CSV (' + n + ' รอบ)' : 'ส่งออกสมุดคะแนน CSV';
      bookBtn.disabled = !n;
    };
    bookBtn.onclick = function () { exportBook(pickedIds(), bookBtn); };
    var cols = [];
    if (d.canExport) cols.push({ label: '', class: 'col-check', get: function (x) {
      var cb = h('input', { type: 'checkbox', 'aria-label': 'เลือกรอบ ' + x.title, checked: st.picked[x.assignmentId] || null });
      cb.onchange = function () { st.picked[x.assignmentId] = cb.checked; refreshBook(); };
      return cb;
    } });
    cols.push(
      { label: 'รอบสอบ', get: function (x) {
        var ph = PHASE[x.phase] || [x.phase, 'gray'];
        return h('span', null, h('a', { href: '#scores/' + encodeURIComponent(x.assignmentId), text: x.title }),
          h('div', { class: 'small muted' }, UI.badge(ph[0], ph[1]), ' ' + typeLabel(x.examType) + ' · ' + RLP.util.thaiDateTime(x.openAt)));
      } },
      { label: 'ตรวจแล้ว', get: function (x) {
        return h('span', null, x.counts.graded + '/' + x.counts.eligible,
          x.counts.pending ? h('div', { class: 'small text-warn', text: 'รอตรวจ ' + x.counts.pending }) : null);
      } },
      { label: 'เต็ม', get: function (x) { return dash(x.fullScore); } },
      { label: 'เฉลี่ย', get: function (x) { return dash(x.stats.mean); } },
      { label: 'SD', get: function (x) { return dash(x.stats.sd); } },
      { label: 'สูงสุด/ต่ำสุด', get: function (x) { return x.stats.n ? x.stats.max + ' / ' + x.stats.min : '-'; } },
      { label: 'ผ่าน/ไม่ผ่าน', get: function (x) { return x.stats.n ? x.stats.pass + ' / ' + x.stats.fail : '-'; } });
    if (d.canExport) cols.push({ label: '', get: function (x) {
      return h('button', { class: 'btn btn-small', type: 'button', text: 'CSV', 'aria-label': 'ส่งออก CSV ' + x.title,
        onclick: function () { openRoundExport(x.assignmentId, x.title, st.groupId); } });
    } });
    listBox.appendChild(h('div', { class: 'card' },
      h('h2', { text: 'รอบสอบ (' + d.items.length + ')' }),
      h('p', { class: 'hint', text: 'สถิติคิดจากคนที่ตรวจเสร็จแล้ว · ผ่าน = ได้ร้อยละ ' + d.passPercent + ' ขึ้นไป · SD แบบตัวอย่าง (N−1)' }),
      d.truncated ? UI.alert('info', 'แสดงเฉพาะรอบล่าสุด ใช้ตัวกรองช่วงวันที่เพื่อดูรอบที่เก่ากว่า') : null,
      UI.table(cols, d.items, 'ยังไม่มีรอบสอบตามตัวกรองนี้'),
      d.canExport && d.items.length ? h('div', { class: 'btn-row' }, bookBtn,
        h('span', { class: 'small muted', text: 'เลือกหลายรอบ → ไฟล์เดียว 1 แถวต่อคน 1 คอลัมน์ต่อรอบ (ไม่รวมคะแนนข้ามรอบ)' })) : null));
    refreshBook();
  }

  function exportBook(ids, btn) {
    if (!ids.length) return;
    var p = { termId: st.termId, subjectId: st.subjectId, assignmentIds: ids };
    if (st.groupId) p.groupId = st.groupId;
    UI.busy(btn, RLP.api.call('export.gradebook', p).then(function (r) {
      RLP.csv.download(r.fileName, r.columns, r.rows, r.summaryRows, r.textCols);
      var sums = r.stats.map(function (s) { return h('li', { text: s.title + ': มีคะแนน ' + s.stats.n + ' คน ผลรวม ' + s.stats.sum }); });
      UI.modal('ส่งออกสมุดคะแนนแล้ว', [
        doneBox(r.counts.students + ' คน · ' + r.counts.rounds + ' รอบ', null, r.checksum),
        h('ul', { class: 'small' }, sums)
      ], [{ text: 'ปิด', kind: 'btn-primary' }]);
    }).catch(function (e) { UI.toast(e.message, 'error'); }), 'กำลังเตรียมไฟล์…');
  }

  RLP.reports = { openRoundExport: openRoundExport };
  RLP.router.add('reports', { render: render, staffOnly: true, perm: 'report.view', mode: 'read' });
})();
