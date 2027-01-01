/**
 * passageEditor.js — บทความ 1 เรื่องต่อคำถามหลายข้อ
 *   #passages/<subjectId>       บทความทั้งหมดของวิชา
 *   #passage/new/<subjectId>    บทความใหม่
 *   #passage/<passageId>        แก้บทความ + คำถามของบทความนี้
 * ข้อสอบที่เผยแพร่แล้วใช้สำเนาเนื้อหาเดิม แก้บทความที่นี่ไม่กระทบ (Server เป็นผู้บังคับ)
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h, U = RLP.util, Q = RLP.qtypes, S = RLP.session;

  /** กล่องบทความ (ใช้ร่วมกันทุกหน้า) — ข้อความล้วน ขึ้นบรรทัดตามที่พิมพ์ */
  RLP.passage = {
    /** @param {{title: string, text: string}} p  @param {string=} label ข้อความเล็กเหนือชื่อเรื่อง */
    box: function (p, label) {
      return h('div', { class: 'psg' },
        label ? h('div', { class: 'psg-label', text: label }) : null,
        h('h3', { class: 'psg-title', lang: 'ru', text: p.title }),
        h('div', { class: 'psg-text', lang: 'ru', text: p.text }));
    },
    /** "ข้อ 3–6" */
    range: function (no, count) { return count > 1 ? 'ข้อ ' + no + '–' + (no + count - 1) : 'ข้อ ' + no; }
  };

  function guard(title) {
    if (S.supports('1.8.0')) return true;
    UI.mount(UI.pageHeader(title), UI.alert('info', 'ระบบนี้ยังไม่เปิดใช้บทความ'));
    return false;
  }

  /* ============================ รายการบทความ ============================ */

  function renderList(params) {
    if (!guard('บทความ')) return;
    var sid = params[0];
    if (!sid) return RLP.router.go('qbank');
    var status = params[1] === 'off' ? 'DISABLED' : 'ACTIVE';
    var flash = RLP.router.takeFlash();
    UI.mount(UI.pageHeader('บทความ'), UI.loading());
    RLP.api.call('passages.list', { subjectId: sid, status: status }).then(function (d) {
      var off = status === 'DISABLED';
      var enc = encodeURIComponent(sid);
      UI.mount(
        UI.pageHeader(off ? 'บทความที่เลิกใช้' : 'บทความ', d.subject.subjectCode + ' ' + d.subject.nameTH,
          d.canEdit && !off ? h('a', { class: 'btn btn-primary', href: '#passage/new/' + enc, text: '+ เพิ่มบทความ' }) : null),
        h('p', null, h('a', { href: off ? '#passages/' + enc : '#qbank/' + enc, text: off ? '← บทความที่ใช้งาน' : '← กลับไปคลังข้อสอบ' })),
        flash ? UI.alert('ok', flash) : null,
        h('div', { class: 'card' }, UI.table([
          { label: 'บทความ', get: function (p) {
            return h('div', { class: 'qb-stem' }, h('a', { href: '#passage/' + encodeURIComponent(p.passageId), lang: 'ru', text: p.title }),
              h('div', { class: 'small muted', lang: 'ru', text: p.excerpt }));
          } },
          { label: 'คำถามพร้อมใช้', get: function (p) { return p.readyCount + ' ข้อ' + (p.draftCount ? ' (ร่าง ' + p.draftCount + ')' : ''); } },
          { label: 'แก้ล่าสุด', get: function (p) { return U.thaiDateTime(p.updatedAt); } }
        ], d.items, off ? 'ไม่มีบทความที่เลิกใช้' : 'ยังไม่มีบทความ — กด "+ เพิ่มบทความ"')),
        off ? null : h('p', { class: 'small' }, h('a', { href: '#passages/' + enc + '/off', text: 'ดูบทความที่เลิกใช้' })));
    }).catch(function (err) { UI.mount(UI.pageHeader('บทความ'), UI.errorBox(err)); });
  }

  /* ============================ เพิ่ม/แก้บทความ ============================ */

  function render(params) {
    if (!guard('บทความ')) return;
    UI.mount(UI.pageHeader('บทความ'), UI.loading());
    if (params[0] === 'new') {
      if (!params[1]) return RLP.router.go('qbank');
      RLP.api.call('passages.list', { subjectId: params[1] }).then(function (d) {
        draw({ passage: null, subject: d.subject, questions: [], canEdit: d.canEdit, canViewKey: d.canViewKey, maxChars: d.maxChars });
      }).catch(fail);
      return;
    }
    RLP.api.call('passages.get', { passageId: params[0] }).then(draw).catch(fail);
  }

  function fail(err) { UI.mount(UI.pageHeader('บทความ'), UI.errorBox(err)); }

  function draw(d) {
    var p = d.passage;
    var enc = encodeURIComponent(d.subject.subjectId);
    var off = p && p.status !== 'ACTIVE';
    var ro = !d.canEdit || off;
    var flash = RLP.router.takeFlash();
    var err = h('div');

    var title = h('input', { name: 'title', maxlength: 150, 'data-cyr': '1', lang: 'ru', disabled: ro, value: p ? p.title : '', placeholder: 'เช่น Моя семья' });
    var text = h('textarea', { name: 'text', rows: 12, maxlength: d.maxChars, 'data-cyr': '1', lang: 'ru', spellcheck: 'false', disabled: ro,
      placeholder: 'พิมพ์หรือวางบทความ — ขึ้นบรรทัดใหม่ได้ นักเรียนเห็นย่อหน้าตามนี้' });
    text.value = p ? p.text : '';
    var count = h('span');
    var paint = function () { count.textContent = text.value.length + ' / ' + d.maxChars + ' ตัวอักษร'; };
    text.addEventListener('input', paint);
    paint();
    var form = h('form', { class: 'qe-form', novalidate: true });
    form.addEventListener('submit', function (e) { e.preventDefault(); });
    var changed = function () { return title.value.trim() !== (p ? p.title : '') || text.value.trim() !== (p ? p.text : ''); };

    var saveBtn = h('button', { class: 'btn btn-primary', type: 'button', text: p ? 'บันทึกบทความ' : 'บันทึก แล้วเพิ่มคำถาม', onclick: function () {
      UI.clear(err);
      UI.showFieldErrors(form, null);
      var miss = {};
      if (!title.value.trim()) miss.title = 'กรุณาใส่ชื่อบทความ';
      if (!text.value.trim()) miss.text = 'กรุณาใส่เนื้อหาบทความ';
      if (Object.keys(miss).length) { UI.showFieldErrors(form, { fields: miss }); return; }
      var body = { subjectId: d.subject.subjectId, title: title.value.trim(), text: text.value };
      if (p) { body.passageId = p.passageId; body.rev = p.rev; }
      UI.busy(saveBtn, RLP.api.call('passages.save', body, { idemKey: RLP.api.newIdemKey() }).then(function (r) {
        RLP.cyr.hide();
        RLP.router.go('passage/' + encodeURIComponent(r.passageId), r.unchanged ? 'ไม่มีอะไรเปลี่ยน' :
          r.created ? 'บันทึกบทความแล้ว ขั้นต่อไปกด "+ เพิ่มคำถาม"' : 'บันทึกบทความแล้ว (ข้อสอบที่เผยแพร่ไปแล้วยังใช้เนื้อหาเดิม)');
      }).catch(function (x) { err.appendChild(UI.errorBox(x)); UI.showFieldErrors(form, x); }), 'กำลังบันทึก…');
    } });

    UI.append(form, [err, h('div', { class: 'card' },
      ro ? null : h('div', { class: 'qe-toolbar' }, h('span'), RLP.cyr.toggleButton()),
      UI.field('ชื่อบทความ (นักเรียนเห็น)', title), UI.field('เนื้อหา', text), h('div', { class: 'hint' }, count),
      ro ? null : h('div', { class: 'actions' }, saveBtn))]);

    var qCard = null;
    if (p) {
      var add = h('button', { class: 'btn btn-primary', type: 'button', text: '+ เพิ่มคำถาม', onclick: function () {
        var go = function () { RLP.router.go('question/new/' + enc + '/' + encodeURIComponent(p.passageId)); };
        if (!changed()) return go();
        UI.confirm('ยังไม่ได้บันทึกบทความ', 'ถ้าไปต่อ ส่วนที่แก้ในบทความจะหายไป', 'ไปต่อโดยไม่บันทึก').then(function (ok) { if (ok) go(); });
      } });
      qCard = h('div', { class: 'card' },
        h('div', { class: 'page-head' }, h('h2', { text: 'คำถามของบทความนี้ (' + d.questions.length + ' ข้อ)' }), ro ? null : add),
        UI.table([
          { label: 'ข้อ', get: function (q) { return String(d.questions.indexOf(q) + 1); } },
          { label: 'โจทย์', get: function (q) { return h('div', { class: 'qb-stem' }, h('div', { lang: 'ru', text: q.stemText || '(ไม่มีโจทย์)' })); } },
          { label: 'ประเภท', get: function (q) { return Q.typeLabel(q.type, true); } },
          { label: 'คะแนน', get: function (q) { return String(q.defaultScore); } },
          { label: 'สถานะ', get: function (q) { return Q.statusBadge(q.status); } },
          { label: '', get: function (q) {
            return h('span', { class: 'row-actions' },
              h('button', { class: 'btn btn-small', type: 'button', text: 'ตัวอย่าง', onclick: function () { RLP.qbankPreview.open(q.questionId, null, d.canViewKey); } }),
              h('a', { class: 'btn btn-small btn-ghost', href: '#question/' + encodeURIComponent(q.questionId), text: d.canEdit && d.canViewKey ? 'แก้ไข' : 'เปิด' }));
          } }
        ], d.questions, 'ยังไม่มีคำถาม — กด "+ เพิ่มคำถาม"'),
        d.questions.length ? h('p', { class: 'hint', text: 'นำไปใช้: เปิดข้อสอบ แล้วกด "+ เพิ่มบทความ" ระบบใส่คำถามที่พร้อมใช้ให้ทั้งชุด' }) : null);
    }
    var statusBtn = p && d.canEdit && (off || !d.questions.length) ? h('button', { class: 'btn btn-small btn-ghost', type: 'button',
      text: off ? 'นำบทความกลับมาใช้' : 'เลิกใช้บทความนี้', onclick: function () {
        UI.askReason(off ? 'นำบทความกลับมาใช้' : 'เลิกใช้บทความ', off ? '' : 'บทความจะไม่แสดงในรายการ แต่ไม่ถูกลบ', 'ยืนยัน').then(function (reason) {
          if (!reason) return;
          RLP.api.call('passages.setStatus', { passageId: p.passageId, status: off ? 'ACTIVE' : 'DISABLED', reason: reason }).then(function () {
            if (off) RLP.router.go('passage/' + encodeURIComponent(p.passageId), 'นำบทความกลับมาใช้แล้ว');
            else RLP.router.go('passages/' + enc, 'เลิกใช้บทความแล้ว');
          }).catch(function (x) { UI.toast(x.message, 'error'); });
        });
      } }) : null;

    UI.mount(UI.pageHeader(p ? 'บทความ' : 'เพิ่มบทความ', d.subject.subjectCode + ' ' + d.subject.nameTH),
      h('p', null, h('a', { href: '#passages/' + enc, text: '← บทความทั้งหมด' })),
      flash ? UI.alert('ok', flash) : null,
      off ? UI.alert('warn', 'บทความนี้เลิกใช้แล้ว นำกลับมาใช้ก่อนจึงแก้ไขได้') : null,
      !d.canEdit ? UI.alert('info', 'คุณดูได้อย่างเดียว (ไม่มีสิทธิ์แก้ไขรายวิชานี้)') : null,
      form, qCard, statusBtn ? h('p', null, statusBtn) : null);
    if (!p && !ro) title.focus();
  }

  RLP.router.add('passages', { render: renderList, staffOnly: true, perm: 'qbank.view', mode: 'read' });
  RLP.router.add('passage', { render: render, staffOnly: true, perm: 'qbank.view', mode: 'read' });
})();
