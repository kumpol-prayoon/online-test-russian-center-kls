/**
 * questionEditor.js — เพิ่ม/แก้ไขข้อสอบ 1 ข้อ
 *   #question/new/<subjectId>   ข้อใหม่
 *   #question/new/<subjectId>/<passageId>   ข้อใหม่ของบทความ (passageEditor.js)
 *   #question/<questionId>      แก้ไข (บันทึก = Version ใหม่ ประวัติเดิมไม่ถูกแก้ทับ)
 * Server ตรวจสิทธิ์ (exam.edit + รายวิชาที่สอน) และตรวจเนื้อหาทั้งหมดซ้ำ
 * การแก้ไขข้อเดิมต้องเห็นเฉลยเดิม จึงต้องมีสิทธิ์ answerKey.view ด้วย
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h, S = RLP.session, Q = RLP.qtypes;

  var GRADES = ['ม.1', 'ม.2', 'ม.3', 'ม.4', 'ม.5', 'ม.6'];

  function render(params) {
    UI.mount(UI.pageHeader('ข้อสอบ'), UI.loading());
    if (params[0] === 'new') {
      var subjectId = params[1];
      if (!subjectId) return RLP.router.go('qbank');
      RLP.api.call('qbank.list', { subjectId: subjectId, pageSize: 1 }).then(function (lst) {
        if (!lst.canEdit) {
          UI.mount(UI.pageHeader('เพิ่มข้อสอบ'), UI.alert('error', 'คุณไม่มีสิทธิ์เพิ่มข้อสอบในรายวิชานี้'));
          return;
        }
        if (!params[2]) return draw(lst, null, null, null);
        return RLP.api.call('passages.get', { passageId: params[2] }).then(function (d) { draw(lst, null, null, d.passage, d.questions.length); });
      }).catch(fail);
      return;
    }
    var questionId = params[0];
    var withKey = S.can('answerKey.view', 'read');
    RLP.api.call('qbank.get', { questionId: questionId, includeKey: withKey }).then(function (g) {
      return RLP.api.call('qbank.list', { subjectId: g.question.subjectId, pageSize: 1 }).then(function (lst) {
        draw(lst, g, g.answerKey || null, g.passage || null);
      });
    }).catch(fail);
  }

  function fail(err) { UI.mount(UI.pageHeader('ข้อสอบ'), UI.errorBox(err)); }

  /**
   * @param lst ผลจาก qbank.list (subject, objectives, facets, canEdit)
   * @param g ผลจาก qbank.get (ข้อเดิม) หรือ null
   * @param ak answerKey (ข้อเดิม) หรือ null
   * @param psg บทความที่ข้อนี้สังกัด หรือ null
   * @param psgCount จำนวนคำถามเดิมของบทความ (เฉพาะข้อใหม่)
   */
  function draw(lst, g, ak, psg, psgCount) {
    var q = g ? g.question : null;
    var subject = lst.subject;
    var canEdit = g ? g.canEdit && !!ak : lst.canEdit;
    var retired = q && q.status === 'RETIRED';
    var exposed = q && q.exposureCount > 0;
    var title = q ? 'แก้ไขข้อสอบ' : psg ? 'เพิ่มคำถามข้อที่ ' + (psgCount + 1) + ' ของบทความ' : 'เพิ่มข้อสอบ';
    var home = psg ? 'passage/' + encodeURIComponent(psg.passageId) : 'qbank/' + encodeURIComponent(subject.subjectId);
    var sub = subject.subjectCode + ' ' + subject.nameTH + (q ? ' · ' + q.questionId + ' · Version ' + q.currentVersion : '');
    var back = h('p', null, h('a', { href: '#' + home, text: psg ? '← กลับไปบทความ' : '← กลับไปคลังข้อสอบ' }));

    var notes = [];
    if (q && !ak) notes.push(UI.alert('info', 'คุณดูได้อย่างเดียว (ไม่มีสิทธิ์ดูเฉลยของวิชานี้ จึงแก้ไขไม่ได้)'));
    else if (q && !g.canEdit) notes.push(UI.alert('info', 'คุณดูได้อย่างเดียว (ไม่มีสิทธิ์แก้ไขรายวิชานี้)'));
    if (retired) notes.push(UI.alert('warn', 'ข้อนี้เลิกใช้แล้ว แก้ไขไม่ได้ — เปลี่ยนสถานะเป็นร่างที่หน้าคลังข้อสอบก่อน'));
    if (exposed) notes.push(UI.alert('warn', 'ข้อนี้เคยถูกใช้สอบแล้ว ' + q.exposureCount + ' ครั้ง: การแก้ไขจะเป็น Version ใหม่ ' +
      'ผลสอบเดิมยังอ้างถึง Version เดิม และเปลี่ยนประเภทข้อสอบไม่ได้'));

    var form = h('form', { class: 'qe-form', novalidate: true });
    form.addEventListener('submit', function (e) { e.preventDefault(); });

    /* ---------- ประเภท ---------- */
    var type = q ? q.type : 'MC_SINGLE';
    var typeSel = UI.select('type', Q.TYPES.map(function (t) { return { value: t.value, label: t.label }; }), type);
    if (exposed) typeSel.disabled = true;

    /* ---------- โจทย์ ---------- */
    var stem = h('textarea', { name: 'stem', rows: 4, maxlength: 2000, 'data-cyr': '1', lang: 'ru', spellcheck: 'false',
      placeholder: 'โจทย์ (รัสเซีย/ไทย) — ข้อเติมคำใช้ [[1]] [[2]] แทนช่องว่าง' });
    stem.value = q && q.stem ? q.stem.text || '' : '';
    var note = h('textarea', { name: 'note', rows: 2, maxlength: 500, 'data-cyr': '1',
      placeholder: 'คำชี้แจงเพิ่มเติม (ไม่บังคับ) เช่น เลือกคำที่เหมาะสมที่สุด' });
    note.value = q && q.stem ? q.stem.note || '' : '';

    /* ---------- ส่วนเฉพาะประเภท ---------- */
    var typeBox = h('div', { class: 'card' });
    var editor = null;
    var prevType = null;
    function buildEditor() {
      var t = typeSel.value;
      var data = q && t === q.type && ak ? { options: q.options, key: ak.key, scoring: ak.scoring, normalize: ak.normalize } :
        (q && t === q.type ? { options: q.options } : {});
      editor = Q.editor(t, data, { stemInput: stem });
      UI.clear(typeBox);
      typeBox.appendChild(editor.el);
      prevType = t;
    }
    typeSel.addEventListener('change', function () {
      if (prevType && prevType !== typeSel.value) {
        UI.confirm('เปลี่ยนประเภทข้อสอบ', 'ตัวเลือกและเฉลยที่กรอกไว้ของประเภทเดิมจะหายไป ต้องการเปลี่ยนหรือไม่',
          'เปลี่ยน').then(function (ok) {
          if (ok) buildEditor(); else typeSel.value = prevType;
        });
      }
    });
    buildEditor();

    /* ---------- ข้อมูลประจำข้อ ---------- */
    var opt = function (list, v, emptyLabel) {
      return UI.select('', [{ value: '', label: emptyLabel || '-' }].concat(list.map(function (x) { return { value: x[0], label: x[1] }; })), v || '');
    };
    var grade = UI.select('gradeLevel', [{ value: '', label: 'ตามรายวิชา' }].concat(GRADES.map(function (x) { return { value: x, label: x }; })),
      q ? q.gradeLevel : (subject.gradeLevel || ''));
    var unitList = 'dl' + RLP.util.randomId(6), lessonList = 'dl' + RLP.util.randomId(6);
    var unit = h('input', { name: 'unit', maxlength: 100, list: unitList, value: q ? q.unit || '' : '', placeholder: 'เช่น หน่วยที่ 1' });
    var lesson = h('input', { name: 'lesson', maxlength: 100, list: lessonList, value: q ? q.lesson || '' : '', placeholder: 'เช่น บทที่ 2' });
    var dl1 = h('datalist', { id: unitList }, (lst.facets.units || []).map(function (u) { return h('option', { value: u }); }));
    var dl2 = h('datalist', { id: lessonList }, (lst.facets.lessons || []).map(function (u) { return h('option', { value: u }); }));
    var skill = opt(Q.SKILLS, q ? q.skill : psg ? 'READING' : ''); skill.name = 'skill';
    var bloom = opt(Q.BLOOMS, q && q.bloom); bloom.name = 'bloom';
    var usage = UI.select('usage', Q.USAGES.map(function (x) { return { value: x[0], label: x[1] }; }), q ? q.usage : 'PRACTICE');
    var diff = UI.select('difficulty', [1, 2, 3, 4, 5].map(function (n) {
      return { value: n, label: n + (n === 1 ? ' (ง่ายมาก)' : n === 3 ? ' (ปานกลาง)' : n === 5 ? ' (ยากมาก)' : '') };
    }), q ? q.difficulty || 3 : 3);
    var score = h('input', { name: 'defaultScore', type: 'number', min: 0.5, max: 100, step: 0.5, value: q ? q.defaultScore : 1 });
    var standard = h('input', { name: 'standard', maxlength: 100, value: q ? q.standard || '' : '', placeholder: 'ไม่บังคับ' });

    var objChecks = [];
    var chosen = q ? q.objectiveIds || [] : [];
    var objBox = lst.objectives.length ? h('div', { class: 'checks qe-objs' }, lst.objectives.map(function (o) {
      var cb = h('input', { type: 'checkbox', checked: chosen.indexOf(o.objectiveId) >= 0 });
      objChecks.push({ id: o.objectiveId, cb: cb });
      return h('label', { class: 'check' }, cb, h('span', null, h('strong', { class: 'mono', text: o.code }), ' ',
        o.description, o.current ? '' : ' (ภาคเรียน ' + o.termId + ')'));
    })) : h('p', { class: 'muted', text: 'ยังไม่มีตัวชี้วัดของวิชานี้ในภาคเรียนปัจจุบัน (เพิ่มได้ที่เมนูตัวชี้วัด)' });

    var explanation = h('textarea', { name: 'explanation', rows: 2, maxlength: 1000, 'data-cyr': '1',
      placeholder: 'อธิบายเฉลย (ไม่บังคับ) — นักเรียนจะเห็นเฉพาะเมื่อครูเปิดให้ดูเฉลยหลังสอบ' });
    explanation.value = ak ? ak.explanation || '' : '';
    var changeNote = q ? h('input', { name: 'changeNote', maxlength: 300, placeholder: 'เช่น แก้คำผิดในตัวเลือก B' }) : null;

    /* ---------- ปุ่ม ---------- */
    var errTop = h('div');
    var previewBox = h('div');
    var previewBtn = h('button', { class: 'btn', type: 'button', text: 'ดูตัวอย่างแบบนักเรียน', onclick: function () { showLocalPreview(); } });
    var saveDraft = h('button', { class: 'btn', type: 'button', text: 'บันทึกร่าง', onclick: function () { save('DRAFT', saveDraft); } });
    var saveReady = h('button', { class: 'btn btn-primary', type: 'button', text: 'บันทึก + พร้อมใช้', onclick: function () { save('READY', saveReady); } });
    var saveNext = psg && !q ? h('button', { class: 'btn btn-primary', type: 'button', text: 'บันทึก + เพิ่มข้อถัดไป',
      onclick: function () { save('READY', saveNext, true); } }) : null;
    var tryBtn = q && ak ? h('button', { class: 'btn btn-ghost', type: 'button', text: 'ทดลองทำ (ข้อที่บันทึกแล้ว)',
      onclick: function () { RLP.qbankPreview.open(q.questionId, null, true); } }) : null;

    function collect(status) {
      var c = editor.collect();
      var p = {
        subjectId: subject.subjectId, type: typeSel.value,
        stem: { text: stem.value, note: note.value },
        gradeLevel: grade.value, unit: unit.value.trim(), lesson: lesson.value.trim(), standard: standard.value.trim(),
        objectiveIds: objChecks.filter(function (x) { return x.cb.checked; }).map(function (x) { return x.id; }),
        skill: skill.value || undefined, bloom: bloom.value || undefined, usage: usage.value,
        difficulty: Number(diff.value), defaultScore: Number(score.value) || 1,
        explanation: explanation.value
      };
      Object.keys(c).forEach(function (k) { p[k] = c[k]; });
      if (status) p.status = status;
      if (psg && !q) p.passageId = psg.passageId;
      if (q) { p.questionId = q.questionId; p.baseVersion = q.currentVersion; p.changeNote = changeNote.value.trim(); }
      return p;
    }

    function showLocalPreview() {
      var p = collect();
      UI.clear(previewBox);
      var r = Q.render(Q.localView(p.type, p, p.defaultScore));
      previewBox.appendChild(h('div', { class: 'card q-preview' },
        h('div', { class: 'page-head' }, h('h2', { text: 'ตัวอย่าง (ยังไม่สลับตัวเลือก)' }),
          h('span', { class: 'muted', text: p.defaultScore + ' คะแนน' })),
        r.el,
        h('p', { class: 'hint', text: 'ตอนสอบจริงตัวเลือกจะถูกสลับตามค่าที่ตั้ง หน้าตาอาจต่างเล็กน้อย' })));
      previewBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function save(status, btn, next) {
      UI.clear(errTop);
      UI.showFieldErrors(form, null);
      var p = collect(status);
      if (!p.stem.text.trim()) {
        UI.showFieldErrors(form, { fields: { stem: 'ต้องมีโจทย์' } });
        stem.focus();
        return;
      }
      UI.busy(btn, RLP.api.call('qbank.save', p, { idemKey: RLP.api.newIdemKey() }).then(function (res) {
        if (res.unchanged) { UI.toast('ไม่มีอะไรเปลี่ยน — ไม่ได้สร้าง Version ใหม่'); return; }
        RLP.cyr.hide();
        if (next) {
          UI.toast('บันทึกข้อที่ ' + (psgCount + 1) + ' แล้ว');
          window.scrollTo(0, 0);
          RLP.router.go('question/new/' + encodeURIComponent(subject.subjectId) + '/' + encodeURIComponent(psg.passageId));
          return;
        }
        RLP.router.go(home,
          (res.created ? 'เพิ่มข้อสอบ ' : 'บันทึก ') + res.questionId + ' (Version ' + res.version + ') สถานะ ' +
          Q.label(Q.STATUSES, res.status) + ' แล้ว');
      }).catch(function (err) {
        errTop.appendChild(UI.errorBox(err));
        UI.showFieldErrors(form, err);
        errTop.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }), 'กำลังบันทึก…');
    }

    var readOnly = !canEdit || retired;
    UI.append(form, [
      errTop,
      psg ? h('details', { class: 'card psg-fold', open: true }, h('summary', { text: 'บทความของคำถามนี้' }), RLP.passage.box(psg)) : null,
      h('div', { class: 'card' },
        h('div', { class: 'qe-toolbar' }, UI.field('ประเภทข้อสอบ', typeSel), RLP.cyr.toggleButton()),
        UI.field('โจทย์', stem), UI.field('คำชี้แจง', note)),
      typeBox,
      h('div', { class: 'card' },
        h('h3', { text: 'ข้อมูลประจำข้อ' }),
        h('div', { class: 'grid-2' },
          UI.field('คะแนนเต็มของข้อ', score, '0.5–100 (แก้ได้อีกตอนจัดชุดข้อสอบ)'),
          UI.field('ระดับความยาก', diff),
          UI.field('ทักษะ', skill), UI.field('ระดับพฤติกรรม (Bloom)', bloom),
          UI.field('หน่วยการเรียนรู้', unit), UI.field('บทเรียน', lesson),
          UI.field('ระดับชั้น', grade), UI.field('การใช้งาน', usage, 'ข้อ "สอบทางการ" ควรเก็บไว้ใช้สอบจริง ไม่ใช้ฝึกหัด'),
          UI.field('มาตรฐาน/สาระ', standard)),
        dl1, dl2,
        h('h3', { text: 'ตัวชี้วัด' }), objBox, h('div', { class: 'field-error', 'data-for': 'objectiveIds' })),
      h('div', { class: 'card' },
        UI.field('คำอธิบายเฉลย', explanation),
        changeNote ? UI.field('บันทึกการแก้ไข (เก็บในประวัติ Version)', changeNote) : null),
      readOnly ? h('div', { class: 'actions' }, previewBtn, tryBtn) :
        h('div', { class: 'actions qe-actions' }, previewBtn, tryBtn, saveDraft, saveNext, saveReady),
      previewBox]);

    if (readOnly) {
      form.querySelectorAll('input,select,textarea').forEach(function (x) { x.disabled = true; });
      form.querySelectorAll('.qt-editor button').forEach(function (x) { x.disabled = true; });
    }

    UI.mount(UI.pageHeader(title, sub), back, notes, form);
    if (!readOnly && !q) stem.focus();
  }

  RLP.router.add('question', { render: render, staffOnly: true, perm: 'qbank.view', mode: 'read' });
})();
