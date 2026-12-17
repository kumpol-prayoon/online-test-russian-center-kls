/**
 * integrity.js — รายงานความผิดปกติหลังสอบ (Prompt 7)
 *   #integrity/<assignmentId>          รายงานทั้งรอบ: คู่ที่ตอบผิดเหมือนกันผิดปกติ, เร็วแต่ถูกมาก, ส่งใกล้กัน,
 *                                       แก้คำตอบหลังกลับจากออกนอกหน้า, ข้อความคล้ายกัน, วางข้อความยาว + ตารางรายคน
 *   #integrity-student/<attemptId>     สรุปรายคน (พิมพ์ได้) + ประวัติผลพิจารณา + ฟอร์มบันทึกผลพิจารณา
 * ทุกอย่างเป็น "ข้อบ่งชี้ให้ครูพิจารณา" ไม่ใช่หลักฐานการทุจริต ระบบไม่ตัดสินหรือลงโทษเอง
 * ผลพิจารณาเป็น Append-only: แก้ = บันทึกรายการใหม่ที่อ้างถึงรายการเดิม (ของเดิมยังอยู่ในประวัติ)
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h;

  var DECISION = {
    NO_ISSUE: ['ไม่พบปัญหา', 'ok'], WARNING: ['ตักเตือน', 'warn'], RETEST: ['ให้สอบใหม่', 'info'], REFER: ['ส่งต่อฝ่ายวิชาการ/ปกครอง', 'error']
  };
  function decisionBadge(d) { var x = DECISION[d] || [d, 'gray']; return UI.badge(x[0], x[1]); }

  /* ---------------- #integrity/<id> ---------------- */

  var rep = { id: '' };

  function renderReport(params, refresh) {
    rep.id = params[0] || '';
    UI.mount(UI.pageHeader('รายงานความผิดปกติ'), UI.loading(refresh ? 'กำลังวิเคราะห์ใหม่… (อาจใช้เวลาสักครู่)' : 'กำลังโหลดรายงาน…'));
    RLP.api.call('integrity.report', { assignmentId: rep.id, refresh: !!refresh }).then(drawReport).catch(function (err) {
      UI.mount(UI.pageHeader('รายงานความผิดปกติ'), UI.errorBox(err), backLink(rep.id));
    });
  }

  function backLink(id) { return h('p', null, h('a', { href: '#round/' + encodeURIComponent(id), text: '‹ กลับหน้ารอบสอบ' })); }

  function drawReport(r) {
    if (!r.ready) {
      UI.mount(UI.pageHeader('รายงานความผิดปกติ'), UI.alert('info', r.message || 'รายงานเปิดได้หลังปิดรอบสอบ'),
        h('p', { class: 'hint disclaimer', text: r.disclaimer }), backLink(r.assignmentId));
      return;
    }
    var byId = {};
    r.students.forEach(function (s) { byId[s.attemptId] = s; });
    var who = function (id) {
      var s = byId[id];
      if (!s) return h('span', { text: id });
      return h('a', { href: '#integrity-student/' + encodeURIComponent(id), text: (s.classNo ? s.classNo + '. ' : '') + (s.name || s.studentCode) });
    };
    var sections = [];

    sections.push(section('ตอบผิดเหมือนกันมากผิดปกติ', 'คู่ที่เลือกตัวเลือกผิดตัวเดียวกันบ่อยเกินกว่าที่ควรเกิดจากความบังเอิญ (คำนวณจากความนิยมของแต่ละตัวเลือกในห้อง)',
      r.similarPairs, [
        { label: 'คู่', get: function (x) { return h('span', null, who(x.a), ' – ', who(x.b)); } },
        { label: 'ผิดเหมือนกัน', get: function (x) { return x.sameWrong + ' ข้อ (จากที่ผิดทั้งคู่ ' + x.bothWrong + ')'; } },
        { label: 'ถ้าบังเอิญควรเหมือน', get: function (x) { return '~' + x.expected + ' ข้อ'; } },
        { label: 'ข้อที่เหมือน', class: 'small', get: function (x) { return x.items.slice(0, 6).join(' · ') + (x.items.length > 6 ? ' …' : ''); } }
      ], 'ไม่พบคู่ที่ตอบผิดเหมือนกันผิดปกติ'));

    sections.push(section('ทำเร็วมากแต่ได้คะแนนสูง', 'ใช้เวลาต่อข้อน้อยกว่า ' + r.rules.speedRatioPct + '% ของค่ากลางห้อง และตอบถูก ≥ ' + r.rules.speedCorrectPct + '%',
      r.fastCorrect, [
        { label: 'นักเรียน', get: function (x) { return who(x.id); } },
        { label: 'วินาที/ข้อ', get: function (x) { return x.perItemSec + ' (ค่ากลางห้อง ' + x.medianSec + ')'; } },
        { label: 'ตอบถูก', get: function (x) { return x.correctPct + '%'; } }
      ], 'ไม่พบ'));

    sections.push(section('ส่งเวลาใกล้กันและตอบผิดเหมือนกัน', 'ส่งห่างกันไม่เกิน ' + r.rules.submitGapSec + ' วินาที และข้อที่มีคนผิดตอบเหมือนกัน ≥ ' + r.rules.submitMatchPct + '%',
      r.submitTogether, [
        { label: 'คู่', get: function (x) { return h('span', null, who(x.a), ' – ', who(x.b)); } },
        { label: 'ส่งห่างกัน', get: function (x) { return x.gapSec + ' วินาที'; } },
        { label: 'เหมือนกัน', get: function (x) { return x.matchPct + '% (' + x.sameWrong + '/' + x.considered + ' ข้อ)'; } }
      ], 'ไม่พบ'));

    sections.push(section('บันทึกคำตอบไม่นานหลังกลับจากออกนอกหน้า', 'ออกนอกหน้า ≥ ' + r.rules.changeMinLeaveSec + ' วินาที แล้วบันทึกคำตอบภายใน ' + r.rules.changeAfterLeaveSec + ' วินาทีหลังกลับมา',
      r.changeAfterLeave, [
        { label: 'นักเรียน', get: function (x) { return who(x.id); } },
        { label: 'จำนวนครั้ง', get: function (x) { return x.count; } },
        { label: 'ข้อ', get: function (x) { return x.items.join(', '); } }
      ], 'ไม่พบ'));

    sections.push(section('ข้อความคำตอบคล้ายกัน (เติมคำ/ตอบสั้น)', 'คำตอบยาว ≥ ' + r.rules.textMinLen + ' ตัวอักษร ที่คล้ายกัน ≥ ' + r.rules.textJaccardPct + '%',
      r.textSimilar, [
        { label: 'คู่', get: function (x) { return h('span', null, who(x.a), ' – ', who(x.b)); } },
        { label: 'คล้าย', get: function (x) { return x.sim + '%'; } },
        { label: 'ข้อ', class: 'small', get: function (x) { return x.item; } }
      ], 'ไม่พบ'));

    sections.push(section('วางข้อความยาว', 'วางข้อความยาว ≥ ' + r.rules.pasteLen + ' ตัวอักษร (เฉพาะข้อสอบที่อนุญาตให้วาง)',
      r.pastes, [
        { label: 'นักเรียน', get: function (x) { return who(x.id); } },
        { label: 'จำนวนครั้ง', get: function (x) { return x.count; } },
        { label: 'ยาวสุด', get: function (x) { return x.maxLen + ' ตัวอักษร'; } }
      ], 'ไม่พบ'));

    var reviews = r.reviews || {};
    var cols = [
      { label: 'ธง', get: function (s) { return RLP.proctor.flagDot(s.flag); } },
      { label: 'เลขที่', get: function (s) { return s.classNo || '-'; } },
      { label: 'ชื่อ', get: function (s) {
        return h('span', null, h('a', { href: '#integrity-student/' + encodeURIComponent(s.attemptId), text: s.name || s.studentCode }),
          h('div', { class: 'small muted' }, h('span', { class: 'mono', text: s.studentCode }), s.groupName ? ' · ' + s.groupName : ''));
      } },
      { label: 'ตอบถูก', get: function (s) { return s.correctPct + '%'; } },
      { label: 'วินาที/ข้อ', get: function (s) { return s.perItemSec || '-'; } },
      { label: 'ข้อสังเกต', class: 'small', get: function (s) {
        var list = s.notes.concat((s.flag.reasons || []).map(function (x) { return x.text; }));
        return list.length ? h('ul', { class: 'notes' }, list.map(function (t) { return h('li', { text: t }); })) : h('span', { class: 'muted', text: '-' });
      } },
      { label: 'ผลพิจารณา', get: function (s) {
        var rv = reviews[s.attemptId];
        return rv ? decisionBadge(rv.decision) : h('span', { class: 'muted small', text: s.notes.length || (s.flag.level && s.flag.level !== 'I') ? 'ยังไม่พิจารณา' : '' });
      } }
    ];
    var withNotes = r.students.filter(function (s) { return s.notes.length || (s.flag.level && s.flag.level !== 'I'); }).length;
    var refreshBtn = h('button', { class: 'btn', type: 'button', text: '↻ วิเคราะห์ใหม่', onclick: function () { renderReport([rep.id], true); } });

    UI.mount(
      UI.pageHeader('รายงานความผิดปกติ', r.title, [refreshBtn, h('button', { class: 'btn', type: 'button', text: '🖨 พิมพ์', onclick: function () { window.print(); } })]),
      h('div', { class: 'alert alert-warn disclaimer', text: r.disclaimer }),
      r.partial ? UI.alert('info', 'ยังมีนักเรียนสอบค้างอยู่ ' + r.live + ' คน รายงานนี้ยังไม่ครบ') : null,
      h('p', { class: 'small muted', text: 'วิเคราะห์ ' + r.analyzed + ' คน · สร้างเมื่อ ' + RLP.util.thaiDateTime(r.builtAt) +
        ' · มีข้อสังเกต ' + withNotes + ' คน' }),
      sections,
      h('div', { class: 'card' }, h('h2', { text: 'รายคน' }),
        h('p', { class: 'hint', text: 'เรียงคนที่มีข้อสังเกตมากไว้บน กดชื่อเพื่อดูสรุปรายคนและบันทึกผลพิจารณา' }),
        UI.table(cols, r.students, 'ยังไม่มีนักเรียนสอบในรอบนี้')),
      h('div', { class: 'card limits' }, h('h2', { text: 'ข้อจำกัดของรายงาน' }), h('ul', null,
        h('li', { text: 'การลอกจากคนที่เก่ง (ตอบถูกเหมือนกัน) ตรวจด้วยวิธีนี้ไม่ได้ เพราะคำตอบถูกเหมือนกันได้ตามปกติ' }),
        h('li', { text: 'ห้องเล็กหรือข้อสอบน้อยกว่า ~20 ข้อ การจับคู่ตอบผิดเหมือนกันจะตรวจพบได้น้อย' }),
        h('li', { text: 'ระบบตรวจ Screenshot มือถือเครื่องที่สอง หรือการใช้ AI ไม่ได้' }),
        h('li', { text: 'ปรับเกณฑ์ได้ที่ ตั้งค่าระบบ → ตัวเลือกขั้นสูง: เกณฑ์ตรวจความผิดปกติ (Admin)' }))),
      backLink(r.assignmentId));
  }

  function section(title, hint, rows, cols, empty) {
    return h('div', { class: 'card ig-section' }, h('h2', null, title, ' ', UI.badge(String(rows.length), rows.length ? 'warn' : 'gray')),
      h('p', { class: 'hint', text: hint }), rows.length ? UI.table(cols, rows) : h('p', { class: 'muted', text: empty }));
  }

  /* ---------------- #integrity-student/<attemptId> ---------------- */

  function renderStudent(params) {
    var id = params[0] || '';
    UI.mount(UI.pageHeader('สรุปรายคน'), UI.loading());
    RLP.api.call('integrity.student', { attemptId: id }).then(drawStudent).catch(function (err) {
      UI.mount(UI.pageHeader('สรุปรายคน'), UI.errorBox(err), h('p', null, h('a', { href: '#rounds', text: '‹ รอบสอบ' })));
    });
  }

  function drawStudent(t) {
    var a = t.attempt, P = RLP.proctor;
    var reviews = (t.reviews || []).slice();
    var latest = reviews.length ? reviews[reviews.length - 1] : null;
    var form = t.canReview ? reviewForm(t, latest) : null;
    UI.mount(
      UI.pageHeader('สรุปรายคน: ' + (t.student.name || t.student.studentCode), t.title,
        [h('button', { class: 'btn', type: 'button', text: '🖨 พิมพ์', onclick: function () { window.print(); } })]),
      h('div', { class: 'alert alert-warn disclaimer', text: t.disclaimer }),
      h('div', { class: 'card' },
        h('dl', { class: 'kv' },
          h('dt', { text: 'นักเรียน' }), h('dd', null, t.student.name, ' ', h('span', { class: 'mono', text: t.student.studentCode })),
          h('dt', { text: 'รอบสอบ' }), h('dd', null, h('a', { href: '#round/' + encodeURIComponent(t.assignmentId), text: t.title })),
          h('dt', { text: 'สถานะ' }), h('dd', null, RLP.rounds.studentBadge(a.status), ' ', h('span', { class: 'small muted', text: 'ครั้งที่ ' + a.attemptNo + (a.set ? ' · ชุด ' + a.set : '') })),
          h('dt', { text: 'เวลา' }), h('dd', { text: (a.startedAt ? 'เริ่ม ' + RLP.util.thaiDateTime(a.startedAt) : '-') +
            (a.submittedAt ? ' · ส่ง ' + RLP.util.thaiDateTime(a.submittedAt) : '') + (a.extensionMin ? ' · เวลาเพิ่ม +' + a.extensionMin + ' นาที' : '') }),
          typeof t.correctPct === 'number' ? h('dt', { text: 'ผล (ประกอบการพิจารณา)' }) : null,
          typeof t.correctPct === 'number' ? h('dd', { text: 'ตอบ ' + t.answered + '/' + a.itemCount + ' ข้อ · ถูก ' + t.correctPct + '% · ' + t.perItemSec + ' วินาที/ข้อ' }) : null)),
      h('div', { class: 'card' }, h('h2', null, 'ข้อบ่งชี้ ', P.flagDot(t.flag)),
        (t.notes.length || t.flag.reasons.length)
          ? h('ul', null, t.notes.map(function (n) { return h('li', { text: n }); }),
            t.flag.reasons.map(function (r) { return h('li', null, P.flagDot({ level: r.level, reasons: [] }), ' ', r.text); }))
          : h('p', { class: 'muted', text: 'ไม่พบข้อบ่งชี้' }),
        t.reportBuiltAt ? h('p', { class: 'hint', text: 'จากรายงานที่สร้างเมื่อ ' + RLP.util.thaiDateTime(t.reportBuiltAt) }) :
          h('p', { class: 'hint', text: 'ข้อสังเกตเชิงเปรียบเทียบกับเพื่อน (ตอบผิดเหมือนกัน ฯลฯ) จะมีหลังปิดรอบ' })),
      h('div', { class: 'card' }, h('h2', { text: 'ผลพิจารณาของครู' }),
        reviews.length ? UI.table([
          { label: 'เวลา', class: 'small', get: function (r) { return RLP.util.thaiDateTime(r.reviewedAt); } },
          { label: 'ผล', get: function (r) { return decisionBadge(r.decision); } },
          { label: 'เหตุผล', get: function (r) { return r.reason; } },
          { label: 'โดย', class: 'small', get: function (r) { return r.reviewedByName; } },
          { label: '', class: 'small muted', get: function (r) { return r === latest ? 'ล่าสุด' : 'ถูกแทนที่'; } }
        ], reviews.slice().reverse()) : h('p', { class: 'muted', text: 'ยังไม่มีผลพิจารณา' }),
        form),
      h('div', { class: 'card' }, h('h2', { text: 'ไทม์ไลน์' + (t.eventTotal > t.events.length ? ' (แสดง ' + t.events.length + ' จาก ' + t.eventTotal + ')' : '') }),
        P.timelineTable(t.events)),
      h('p', { class: 'small muted print-only', text: 'พิมพ์เมื่อ ' + RLP.util.thaiDateTime(new Date().toISOString()) + ' · ลงชื่อครูผู้พิจารณา ............................................' }),
      h('p', { class: 'no-print' }, h('a', { href: '#integrity/' + encodeURIComponent(t.assignmentId), text: '‹ กลับรายงานทั้งรอบ' })));
  }

  /** ฟอร์มบันทึกผลพิจารณา (เพิ่มรายการใหม่เสมอ — ของเดิมไม่ถูกแก้ทับ) */
  function reviewForm(t, latest) {
    var sel = UI.select('decision', [{ value: '', label: '— เลือกผล —' }].concat(Object.keys(DECISION).map(function (k) {
      return { value: k, label: DECISION[k][0] };
    })), '');
    var ta = h('textarea', { name: 'reason', rows: 3, maxlength: 500, placeholder: 'เหตุผล/สิ่งที่ตรวจพบ (บันทึกในประวัติ)' });
    var err = h('div');
    var btn = h('button', { class: 'btn btn-primary', type: 'button', text: latest ? 'บันทึกผลใหม่ (แทนที่ผลล่าสุด)' : 'บันทึกผลพิจารณา' });
    btn.addEventListener('click', function () {
      UI.clear(err);
      if (!sel.value) { err.appendChild(UI.alert('error', 'กรุณาเลือกผลพิจารณา')); return; }
      if (ta.value.trim().length < 3) { err.appendChild(UI.alert('error', 'กรุณาระบุเหตุผลอย่างน้อย 3 ตัวอักษร')); return; }
      var p = { attemptId: t.attemptId, decision: sel.value, reason: ta.value.trim() };
      if (latest) p.supersedesId = latest.reviewId;
      UI.busy(btn, RLP.api.call('integrity.review.save', p).then(function () {
        UI.toast('บันทึกผลพิจารณาแล้ว');
        renderStudent([t.attemptId]);
      }).catch(function (x) {
        err.appendChild(UI.errorBox(x.code === 'CONFLICT' ? { message: 'มีครูท่านอื่นบันทึกผลก่อนหน้า กรุณาโหลดหน้าใหม่แล้วตรวจอีกครั้ง' } : x));
      }));
    });
    return h('div', { class: 'review-form no-print' }, h('h3', { text: 'บันทึกผลพิจารณา' }),
      UI.field('ผล', sel), UI.field('เหตุผล', ta), err, h('div', { class: 'actions' }, btn),
      h('p', { class: 'hint', text: 'ระบบไม่ลงโทษหรือยกเลิกการสอบเอง ถ้าตัดสินให้สอบใหม่ ให้ใช้ปุ่ม "ยกเลิกการสอบครั้งนี้" ในหน้าคุมสอบ หรือแจกรอบใหม่' }));
  }

  RLP.router.add('integrity', { render: function (p) { renderReport(p, false); }, perm: 'event.view', mode: 'read', staffOnly: true });
  RLP.router.add('integrity-student', { render: renderStudent, perm: 'event.view', mode: 'read', staffOnly: true });
})();
