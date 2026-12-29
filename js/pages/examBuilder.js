/**
 * examBuilder.js — สร้าง/แก้ข้อสอบ (#exam/<examId> หรือ #exam/<examId>/v/<version> ดู Version ที่เผยแพร่แล้ว)
 * แท็บ: ข้อสอบ | ข้อมูลทั่วไป | ตั้งค่า | ตรวจก่อนเผยแพร่ | ดูแบบนักเรียน
 * โหมดง่าย (ค่าเริ่มต้น) = เลือกข้อเองอย่างเดียว · โหมดขั้นสูง = กฎสุ่ม แบ่งตอน ชุด A-F
 * คะแนนเต็มคิดจากผลรวมอัตโนมัติเป็นค่าเริ่มต้น (settings.scoring.autoFullScore — Server คำนวณเอง)
 *
 * - แก้ในหน่วยความจำ แล้วกด "บันทึก" ส่งทั้งฉบับไป exams.save (rev กันบันทึกทับงานของครูคนอื่น)
 * - งานที่ยังไม่บันทึกเก็บไว้ในหน่วยความจำของแท็บนี้ (ไม่เขียนลงเครื่อง) กลับมาหน้านี้แล้วกู้คืนได้
 * - Version ที่เผยแพร่แล้วแก้ไม่ได้ (Server ตรวจ) ต้องกด "แก้ไข (สร้าง Version ใหม่)"
 * - หน้านี้ไม่มีเฉลยเลย ครูดูเฉลยรายข้อจากคลังข้อสอบ
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h, Q = RLP.qtypes;

  var TABS = [{ key: 'items', label: 'ข้อสอบ' }, { key: 'general', label: 'ข้อมูลทั่วไป' }, { key: 'settings', label: 'ตั้งค่า' },
    { key: 'check', label: 'ตรวจก่อนเผยแพร่' }, { key: 'preview', label: 'ดูแบบนักเรียน' }];

  var st = null; // สถานะของหน้าที่เปิดอยู่

  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

  function drafts() { RLP.state.examDrafts = RLP.state.examDrafts || {}; return RLP.state.examDrafts; }

  window.addEventListener('beforeunload', function (e) {
    if (st && st.dirty) { e.preventDefault(); e.returnValue = ''; }
  });

  function render(params) {
    var examId = params[0];
    var version = params[1] === 'v' ? Number(params[2]) || 0 : 0;
    if (!examId) return RLP.router.go('exams');
    rememberDraft();
    UI.mount(UI.pageHeader('ข้อสอบ'), UI.loading());
    load(examId, version, st && st.examId === examId ? st.tab : 'items');
  }

  /** เก็บงานที่ยังไม่บันทึกของหน้าก่อนหน้าไว้ในหน่วยความจำ */
  function rememberDraft() {
    if (st && st.dirty && !st.readOnly) {
      drafts()[st.examId] = { rev: st.rev, meta: st.meta, settings: st.settings, items: st.items, clear: st.clear,
        resetSettings: st.resetSettings };
    }
  }

  function load(examId, version, tab) {
    var p = { examId: examId };
    if (version) p.version = version;
    return RLP.api.call('exams.get', p).then(function (d) {
      var e = d.exam;
      var snapshot = d.snapshot;
      var src = snapshot || e;
      st = {
        examId: examId, data: d, tab: tab || 'items', version: d.version, viewVersion: version,
        readOnly: !!d.readOnly, rev: e.rev, dirty: false, resetSettings: false, clear: [],
        meta: { title: src.title, description: src.description || '', instructions: src.instructions || '', examType: src.examType,
          fullScore: src.fullScore, durationMin: src.durationMin, attemptPolicy: src.attemptPolicy },
        settings: clone(snapshot ? snapshot.settings : e.settings),
        items: d.items.map(function (it) { return clone(it); }),
        check: d.check || null, preview: null
      };
      st.settings.scoring = st.settings.scoring || {};
      if (st.settings.scoring.autoFullScore !== false) st.settings.scoring.autoFullScore = true;
      st.advanced = advancedFor(examId, st);
      var saved = drafts()[examId];
      if (saved && !st.readOnly && !version) {
        delete drafts()[examId];
        if (saved.rev === st.rev) {
          st.meta = saved.meta; st.settings = saved.settings; st.items = saved.items; st.clear = saved.clear || [];
          st.resetSettings = saved.resetSettings; st.dirty = true;
          st.flash = 'กู้คืนการแก้ไขที่ยังไม่บันทึกแล้ว อย่าลืมกด "บันทึก"';
        } else {
          st.flash = 'มีครูคนอื่นบันทึกข้อสอบนี้หลังจากที่คุณแก้ค้างไว้ การแก้ไขที่ยังไม่บันทึกจึงไม่ถูกกู้คืน';
        }
      }
      draw();
    }).catch(function (err) {
      UI.mount(UI.pageHeader('ข้อสอบ'), UI.errorBox(err), h('a', { class: 'btn', href: '#exams', text: '‹ กลับรายการข้อสอบ' }));
    });
  }

  /** โหมดขั้นสูง: เปิดเอง หรือข้อสอบใช้กฎสุ่ม/หลายตอน/ชุด A-F อยู่แล้ว */
  function advancedFor(examId, s) {
    RLP.state.examAdvanced = RLP.state.examAdvanced || {};
    if (RLP.state.examAdvanced[examId] !== undefined) return RLP.state.examAdvanced[examId];
    return s.items.some(function (it) { return it.kind === 'POOL'; }) || (s.settings.sections || []).length > 1 ||
      ((s.settings.randomize || {}).sets || []).length > 0;
  }
  function setAdvanced(on) {
    RLP.state.examAdvanced = RLP.state.examAdvanced || {};
    RLP.state.examAdvanced[st.examId] = on;
    st.advanced = on;
    draw();
  }
  function autoFull() { return (st.settings.scoring || {}).autoFullScore !== false; }

  function reload(tab) { st.dirty = false; return load(st.examId, st.viewVersion, tab || st.tab); }

  function markDirty() {
    st.dirty = true;
    updateBar();
  }

  /* ============================ โครงหน้า ============================ */

  var barEl = null;

  function workingTotals() {
    var score = 0, n = 0;
    st.items.forEach(function (it) {
      var pick = it.kind === 'POOL' ? (Number(it.pick) || 1) : 1;
      score += (Number(it.score) || 0) * pick; n += pick;
    });
    return { score: r2(score), n: n };
  }

  function updateBar() {
    if (!barEl) return;
    UI.clear(barEl);
    var t = workingTotals();
    var full = autoFull() && !st.readOnly ? t.score : r2(st.meta.fullScore);
    var ok = t.score === full && full > 0;
    UI.append(barEl, [
      h('span', null, 'คะแนนรวม ', h('strong', { class: ok ? '' : 'text-error', text: t.score + ' / ' + full }), ' · ', t.n + ' ข้อ',
        autoFull() && !st.readOnly ? h('span', { class: 'small muted', text: ' (คะแนนเต็มคิดจากผลรวมอัตโนมัติ)' }) : null),
      st.readOnly ? null : h('span', { class: 'muted small', text: st.dirty ? '● ยังไม่บันทึก' : 'บันทึกแล้ว' }),
      st.readOnly ? null : h('button', { class: 'btn btn-primary', type: 'button', text: 'บันทึก', disabled: !st.dirty,
        onclick: function (ev) { save(ev.currentTarget); } })
    ]);
  }

  function draw() {
    var d = st.data, e = d.exam;
    var subj = d.subject ? d.subject.subjectCode + ' ' + d.subject.nameTH : '';
    var sub = [subj, RLP.exams.typeLabel(st.meta.examType), 'v' + st.version].join(' · ');
    var head = UI.pageHeader(st.meta.title || '(ไม่มีชื่อ)', sub, headerActions());
    var badges = h('div', { class: 'ex-badges' }, RLP.exams.statusBadge(e),
      st.viewVersion ? UI.badge('กำลังดู Version ' + st.viewVersion + ' (อ่านอย่างเดียว)', 'info') : null,
      !st.viewVersion && st.readOnly && d.canEdit && !e.hasDraft && e.status === 'PUBLISHED' ?
        UI.badge('เผยแพร่แล้ว แก้ไม่ได้ — กด "แก้ไข (สร้าง Version ใหม่)"', 'gray') : null,
      d.staleCount ? UI.badge(d.staleCount + ' ข้อถูกแก้ในคลังหลังเผยแพร่ (ฉบับนี้ยังใช้ของเดิม)', 'warn') : null,
      st.settings.graded === false ? UI.badge('ไม่นับคะแนน', 'info') : null);
    var body = h('div');
    barEl = h('div', { class: 'qe-actions ex-bar' });
    var flash = RLP.router.takeFlash() || st.flash;
    st.flash = '';
    UI.mount(
      h('p', null, h('a', { href: '#exams', text: '‹ รายการข้อสอบ' })),
      head, badges,
      flash ? UI.alert('info', flash) : null,
      st.viewVersion ? null : stepBar(),
      UI.tabs(TABS, st.tab, function (k) { st.tab = k; draw(); }),
      body, barEl);
    updateBar();
    var fn = { general: tabGeneral, items: tabItems, settings: tabSettings, check: tabCheck, preview: tabPreview }[st.tab];
    fn(body);
  }

  /** แถบขั้นตอน ① เลือกข้อ → ② ตรวจคะแนน → ③ ดูตัวอย่าง → ④ เผยแพร่ */
  function stepBar() {
    var e = st.data.exam;
    var t = workingTotals();
    var published = e.status === 'PUBLISHED' && !e.hasDraft;
    var full = autoFull() ? t.score : r2(st.meta.fullScore);
    var hasErr = st.check && st.check.errors && st.check.errors.length;
    var steps = [
      ['เลือกข้อ', t.n > 0, function () { st.tab = 'items'; draw(); }],
      ['ตรวจคะแนน', t.n > 0 && t.score === full && !hasErr && !st.dirty, function () { st.tab = 'check'; draw(); }],
      ['ดูตัวอย่าง', !!st.previewed || published, function () { st.tab = 'preview'; draw(); }],
      ['เผยแพร่', published, function () { if (!published && st.data.canEdit) openPublish(); }]
    ];
    return h('ol', { class: 'ex-steps' }, steps.map(function (s, i) {
      return h('li', { class: s[1] ? 'done' : '' }, h('button', { type: 'button', class: 'btn btn-small btn-ghost', onclick: s[2],
        text: (s[1] ? '✓ ' : (i + 1) + '. ') + s[0] }));
    }));
  }

  function headerActions() {
    var d = st.data, e = d.exam;
    var b = [];
    if (st.viewVersion) {
      b.push(h('a', { class: 'btn', href: '#exam/' + encodeURIComponent(st.examId), text: 'กลับฉบับล่าสุด' }));
      return b;
    }
    if (d.canEdit && e.hasDraft) {
      b.push(h('button', { class: 'btn btn-primary', type: 'button', text: 'เผยแพร่…', onclick: openPublish }));
    }
    if (e.status === 'PUBLISHED' && e.publishedVersion && RLP.session.can('exam.assign', 'write')) {
      b.push(h('a', { class: 'btn ' + (e.hasDraft ? '' : 'btn-primary'), href: '#assign/' + encodeURIComponent(st.examId), text: 'แจกข้อสอบ' }));
    }
    if (d.canEdit && e.status === 'PUBLISHED' && !e.hasDraft) {
      b.push(h('button', { class: 'btn btn-primary', type: 'button', text: 'แก้ไข (สร้าง Version ใหม่)', onclick: function (ev) {
        UI.busy(ev.currentTarget, RLP.api.call('exams.newDraft', { examId: st.examId }, { idemKey: RLP.api.newIdemKey() }).then(function (r) {
          UI.toast('เปิดร่าง Version ' + r.version + ' แล้ว — รอบสอบเดิมยังใช้ Version ' + e.publishedVersion);
          return reload();
        }).catch(function (x) { UI.toast(x.message, 'error'); }));
      } }));
    }
    var more = [];
    more.push(['ประวัติ Version', openVersions]);
    if (d.canEdit && e.hasDraft && e.publishedVersion) more.push(['ทิ้งร่าง กลับไปใช้ v' + e.publishedVersion, discardDraft]);
    if (RLP.session.can('exam.edit', 'write')) {
      if (d.canEdit) more.push(['บันทึกเป็นแม่แบบ', openTemplate]);
      more.push(['สำเนาข้อสอบ', function () {
        RLP.api.call('exams.copy', { examId: st.examId }, { idemKey: RLP.api.newIdemKey() }).then(function (r) {
          RLP.router.go('exam/' + r.examId, 'สำเนาข้อสอบแล้ว (เป็นร่างใหม่)');
        }).catch(function (x) { UI.toast(x.message, 'error'); });
      }]);
    }
    if (RLP.session.can('exam.edit', 'write') && (d.canEdit || e.status === 'ARCHIVED')) {
      more.push([e.status === 'ARCHIVED' ? 'นำกลับมาใช้' : 'เก็บเข้าคลัง', function () {
        RLP.exams.setStatus(e, e.status === 'ARCHIVED' ? 'RESTORE' : 'ARCHIVED', function () { reload(); });
      }]);
    }
    var menu = UI.select('more', [{ value: '', label: 'เพิ่มเติม…' }].concat(more.map(function (m, i) { return { value: String(i), label: m[0] }; })), '');
    menu.setAttribute('aria-label', 'คำสั่งเพิ่มเติม');
    menu.className = 'ex-more';
    menu.addEventListener('change', function () {
      var i = menu.value; menu.value = '';
      if (i !== '') more[Number(i)][1]();
    });
    b.push(menu);
    return b;
  }

  /* ============================ แท็บ: ข้อมูลทั่วไป ============================ */

  function tabGeneral(body) {
    var ro = st.readOnly, m = st.meta, s = st.settings;
    var hd = s.header = s.header || {};
    var input = function (key, attrs, obj) {
      obj = obj || m;
      var a = { value: obj[key] === null || obj[key] === undefined ? '' : obj[key], disabled: ro };
      Object.keys(attrs).forEach(function (k) { if (k !== 'tag') a[k] = attrs[k]; });
      var i = h(attrs.tag || 'input', a);
      i.addEventListener('input', function () {
        var v = i.value;
        if (attrs.type === 'number') obj[key] = v.trim() === '' ? null : Number(v);
        else obj[key] = v;
        if ((key === 'description' || key === 'instructions') && obj === m) {
          st.clear = st.clear.filter(function (x) { return x !== key; });
          if (!v.trim()) st.clear.push(key);
        }
        markDirty();
      });
      return i;
    };
    var type = UI.select('examType', RLP.exams.TYPES.map(function (t) {
      return { value: t[0], label: t[1] + ' (' + RLP.exams.LEVEL_LABEL[t[2]] + ')' };
    }), m.examType);
    type.disabled = ro;
    type.addEventListener('change', function () {
      var nv = type.value;
      UI.confirm('เปลี่ยนประเภทการสอบ', 'ต้องการใช้ค่าตั้งต้นของประเภท "' + RLP.exams.typeLabel(nv) + '" ด้วยหรือไม่? ' +
        '(การแสดงข้อสอบ ความปลอดภัย การแสดงคะแนน การนับคะแนน — ตอนและหัวกระดาษคงเดิม) ระบบจะปรับเมื่อกดบันทึก', 'ใช้ค่าตั้งต้น').then(function (yes) {
        m.examType = nv;
        st.resetSettings = !!yes;
        markDirty();
        if (yes) UI.toast('ค่าตั้งจะคืนเป็นค่าตั้งต้นของประเภทใหม่เมื่อบันทึก');
        draw();
      });
    });
    var graded = h('input', { type: 'checkbox', checked: s.graded !== false, disabled: ro });
    graded.addEventListener('change', function () { s.graded = graded.checked; markDirty(); });
    var chk = function (obj, key, text) {
      var cb = h('input', { type: 'checkbox', checked: !!obj[key], disabled: ro });
      cb.addEventListener('change', function () { obj[key] = cb.checked; markDirty(); });
      return h('label', { class: 'check' }, cb, text);
    };

    UI.append(body, [
      h('div', { class: 'card' },
        UI.field('ชื่อข้อสอบ', input('title', { type: 'text', maxlength: 150, required: true })),
        h('div', { class: 'grid-2' },
          UI.field('ประเภทการสอบ', type, st.resetSettings ? 'จะคืนค่าตั้งต้นของประเภทนี้เมื่อบันทึก' : null),
          autoFull() ? h('div', { class: 'field' }, h('label', { text: 'คะแนนเต็ม' }),
            h('div', { class: 'big', text: String(workingTotals().score) }), autoBox()) :
            UI.field('คะแนนเต็ม', input('fullScore', { type: 'number', min: 0.25, max: 1000, step: 0.25, inputmode: 'decimal' }),
              'ต้องเท่ากับคะแนนรวมของทุกข้อจึงจะเผยแพร่ได้'),
          autoFull() ? null : autoBox(),
          UI.field('เวลาสอบ (นาที)', input('durationMin', { type: 'number', min: 1, max: 300, inputmode: 'numeric' }))),
        h('div', { class: 'field' }, h('label', { class: 'check' }, graded, 'นับคะแนน (นำไปคิดเกรด)'),
          h('div', { class: 'hint', text: 'ไม่นับคะแนน: ใช้ข้อที่ตั้งเป็น "สอบทางการ" ไม่ได้ กฎสุ่มจะข้ามข้อเหล่านั้นให้อัตโนมัติ' })),
        UI.field('คำอธิบาย (ครูเห็นเท่านั้น)', input('description', { tag: 'textarea', rows: 2, maxlength: 1000 })),
        UI.field('คำชี้แจงก่อนเริ่มสอบ (นักเรียนเห็น)', input('instructions', { tag: 'textarea', rows: 3, maxlength: 2000, 'data-cyr': '1' }))),
      h('div', { class: 'card' }, h('h2', { text: 'หัวกระดาษ' }),
        UI.field('บรรทัดเพิ่มเติม', input('line1', { type: 'text', maxlength: 150, placeholder: 'เช่น สอบย่อยครั้งที่ 1' }, hd)),
        h('div', { class: 'checks' }, chk(hd, 'showSchool', 'แสดงชื่อโรงเรียน'), chk(hd, 'showTeacher', 'แสดงชื่อครูผู้สอน'))),
      st.advanced ? sectionsCard() : null
    ]);

    function autoBox() {
      var cb = h('input', { type: 'checkbox', checked: autoFull(), disabled: ro });
      cb.addEventListener('change', function () {
        st.settings.scoring.autoFullScore = cb.checked;
        if (!cb.checked) st.meta.fullScore = workingTotals().score;
        markDirty(); draw();
      });
      return h('label', { class: 'check' }, cb, 'คิดคะแนนเต็มจากผลรวมของทุกข้อ (แนะนำ)');
    }
  }

  function sectionsCard() {
    var ro = st.readOnly, s = st.settings;
    s.sections = s.sections && s.sections.length ? s.sections : [{ name: '', instructions: '' }];
    var box = h('div', { class: 'card' });
    var redraw = function () { var n = sectionsCard(); box.parentNode.replaceChild(n, box); };
    UI.append(box, [h('h2', { text: 'ตอนของข้อสอบ' }),
      h('p', { class: 'hint', text: 'แบ่งข้อสอบเป็นตอน เช่น ตอนที่ 1 การฟัง ตอนที่ 2 การอ่าน (สูงสุด 10 ตอน) — ถ้ามีตอนเดียวไม่ต้องตั้งชื่อ' })]);
    s.sections.forEach(function (sec, i) {
      var name = h('input', { type: 'text', maxlength: 100, value: sec.name || '', disabled: ro, placeholder: 'ตอนที่ ' + (i + 1) });
      name.addEventListener('input', function () { sec.name = name.value; markDirty(); });
      var ins = h('input', { type: 'text', maxlength: 500, value: sec.instructions || '', disabled: ro, placeholder: 'คำชี้แจงของตอน (ไม่บังคับ)', 'data-cyr': '1' });
      ins.addEventListener('input', function () { sec.instructions = ins.value; markDirty(); });
      var used = st.items.filter(function (it) { return (it.section || 0) === i; }).length;
      box.appendChild(h('div', { class: 'qt-row ex-sec' }, h('strong', { text: (i + 1) + '.' }), name, ins,
        ro || s.sections.length < 2 ? null : h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: '✕',
          'aria-label': 'ลบตอนที่ ' + (i + 1), onclick: function () {
            var go = function () {
              s.sections.splice(i, 1);
              st.items.forEach(function (it) { if (it.section === i) it.section = 0; else if (it.section > i) it.section--; });
              markDirty(); redraw();
            };
            if (!used) return go();
            UI.confirm('ลบตอน', 'ตอนนี้มี ' + used + ' ช่อง จะย้ายไปตอนที่ 1', 'ลบตอน').then(function (y) { if (y) go(); });
          } })));
    });
    if (!ro && s.sections.length < 10) {
      box.appendChild(h('button', { class: 'btn btn-small', type: 'button', text: '+ เพิ่มตอน', onclick: function () {
        s.sections.push({ name: '', instructions: '' }); markDirty(); redraw();
      } }));
    }
    return box;
  }

  /* ============================ แท็บ: ข้อสอบ ============================ */

  function sectionName(i) {
    var s = st.settings.sections || [];
    return s.length > 1 || (s[0] && s[0].name) ? ((s[i] && s[i].name) || ('ตอนที่ ' + (i + 1))) : '';
  }

  function poolSummary(it) {
    var f = it.filter || {};
    var parts = [];
    if (it.questionIds && it.questionIds.length) parts.push('จากข้อที่เลือก ' + it.questionIds.length + ' ข้อ');
    if (f.skill) parts.push('ทักษะ' + Q.label(Q.SKILLS, f.skill));
    if (f.difficultyMin || f.difficultyMax) parts.push('ยาก ' + (f.difficultyMin || 1) + '–' + (f.difficultyMax || 5));
    if (f.types && f.types.length) parts.push(f.types.map(function (t) { return Q.typeLabel(t, true); }).join('/'));
    if (f.objectiveIds && f.objectiveIds.length) {
      var codes = (st.data.objectives || []).filter(function (o) { return f.objectiveIds.indexOf(o.objectiveId) >= 0; })
        .map(function (o) { return o.code; });
      parts.push('ตัวชี้วัด ' + codes.join(', '));
    }
    if (f.unit) parts.push('หน่วย ' + f.unit);
    if (f.lesson) parts.push('บท ' + f.lesson);
    return parts.length ? parts.join(' · ') : 'ทุกข้อที่พร้อมใช้ในคลัง';
  }

  function tabItems(body) {
    var ro = st.readOnly;
    var nSec = (st.settings.sections || []).length || 1;
    var list = h('div');
    var drawList = function () {
      UI.clear(list);
      if (!st.items.length) {
        list.appendChild(UI.alert('info', ro ? 'ไม่มีข้อสอบ' : 'ยังไม่มีข้อ — กด "+ เลือกข้อจากคลัง" หรือ "+ กฎสุ่ม"'));
        return;
      }
      var no = 0;
      var titles = st.data.passageTitles || {};
      for (var s = 0; s < nSec; s++) {
        var lastP = '';
        var rows = [];
        st.items.forEach(function (it, idx) { if ((it.section || 0) === s) rows.push({ it: it, idx: idx }); });
        if (nSec > 1 || sectionName(s)) list.appendChild(h('h3', { text: sectionName(s) + ' (' + rows.length + ' ช่อง)' }));
        rows.forEach(function (r) {
          var it = r.it;
          var pid = (it.question || {}).passageId || '';
          if (pid && pid !== lastP) list.appendChild(h('div', { class: 'ex-psg' }, '📖 บทความ: ', h('span', { lang: 'ru', text: titles[pid] || '' })));
          lastP = pid;
          var from = no + 1;
          no += it.kind === 'POOL' ? (Number(it.pick) || 1) : 1;
          var row = itemRow(it, r.idx, from === no ? String(no) : from + '–' + no, drawList);
          if (pid) row.classList.add('in-psg');
          list.appendChild(row);
        });
      }
    };
    drawList();
    var adv = st.advanced;
    var actions = ro ? null : h('div', { class: 'actions' },
      h('button', { class: 'btn btn-primary', type: 'button', text: '+ เลือกข้อจากคลัง', onclick: function () { openPicker(drawList); } }),
      RLP.session.supports('1.8.0') ? h('button', { class: 'btn btn-primary', type: 'button', text: '+ เพิ่มบทความ', onclick: function () { openPassages(drawList); } }) : null,
      adv ? h('button', { class: 'btn', type: 'button', text: '+ กฎสุ่ม', onclick: function () { openPool(null, drawList); } }) : null,
      adv && !autoFull() ? h('button', { class: 'btn btn-ghost', type: 'button', text: 'แบ่งคะแนนเต็มเท่ากันทุกข้อ', onclick: function () { spreadScore(drawList); } }) : null,
      h('button', { class: 'btn btn-ghost btn-small', type: 'button', text: adv ? 'ซ่อนตัวเลือกขั้นสูง' : 'ตัวเลือกขั้นสูง (กฎสุ่ม · แบ่งตอน · ชุด A/B/C)',
        onclick: function () { setAdvanced(!adv); } }));
    UI.append(body, [
      h('div', { class: 'card' }, actions,
        ro ? null : h('p', { class: 'hint', text: adv ?
          'กฎสุ่ม = นักเรียนแต่ละคนได้ข้อต่างกันจากคลังที่ตรงเงื่อนไข ไม่ต้องเลือกข้อเหล่านั้นซ้ำด้วย "เลือกข้อจากคลัง"' :
          'กด "+ เลือกข้อจากคลัง" ติ๊กข้อที่ต้องการ แล้วกดบันทึก — ลำดับข้อและตัวเลือกจะสลับให้นักเรียนแต่ละคนอัตโนมัติ' }),
        list)]);
  }

  function itemRow(it, idx, label, redraw) {
    var ro = st.readOnly;
    var nSec = (st.settings.sections || []).length || 1;
    var content;
    if (it.kind === 'QUESTION') {
      var q = it.question || {};
      content = h('div', { class: 'qb-stem' },
        h('div', { lang: 'ru', text: q.stemText || it.questionId }),
        h('div', { class: 'small muted' }, Q.typeLabel(q.type, true), ' · ', h('span', { class: 'mono', text: it.questionId + ' v' + (q.version || '') }),
          q.skill ? ' · ' + Q.label(Q.SKILLS, q.skill) : '', q.difficulty ? ' · ยาก ' + q.difficulty : '', ' ',
          q.status && q.status !== 'READY' ? Q.statusBadge(q.status) : null,
          q.usage === 'FORMAL' ? UI.badge('ทางการ', 'info') : null,
          q.exposureCount >= 3 ? UI.badge('ใช้สอบแล้ว ' + q.exposureCount + ' ครั้ง', 'warn') : null));
    } else {
      content = h('div', { class: 'qb-stem' },
        h('div', null, h('strong', { text: '🎲 สุ่ม ' + it.pick + ' ข้อ' }), it.available !== undefined ? ' จาก ' + it.available + ' ข้อที่ใช้ได้' : ''),
        h('div', { class: 'small muted', text: poolSummary(it) }));
    }
    var score = h('input', { type: 'number', min: 0.25, max: 100, step: 0.25, inputmode: 'decimal', value: it.score, disabled: ro,
      'aria-label': 'คะแนนช่อง ' + label, class: 'ex-score' });
    score.addEventListener('input', function () { it.score = score.value === '' ? 0 : Number(score.value); markDirty(); });
    var ctrls = [];
    if (!ro) {
      if (nSec > 1) {
        var sec = UI.select('section', (st.settings.sections || []).map(function (s, i) { return { value: String(i), label: sectionName(i) }; }), String(it.section || 0));
        sec.setAttribute('aria-label', 'ตอน');
        sec.className = 'ex-secsel';
        sec.addEventListener('change', function () { it.section = Number(sec.value); markDirty(); redraw(); });
        ctrls.push(sec);
      }
      ctrls.push(h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: '↑', 'aria-label': 'เลื่อนขึ้น', disabled: idx === 0,
        onclick: function () { move(idx, -1); redraw(); } }));
      ctrls.push(h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: '↓', 'aria-label': 'เลื่อนลง', disabled: idx === st.items.length - 1,
        onclick: function () { move(idx, 1); redraw(); } }));
      if (it.kind === 'POOL') ctrls.push(h('button', { class: 'btn btn-small', type: 'button', text: 'แก้กฎ', onclick: function () { openPool(it, redraw); } }));
      ctrls.push(h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: '✕', 'aria-label': 'นำออก', onclick: function () {
        st.items.splice(idx, 1); markDirty(); redraw();
      } }));
    } else if (it.kind === 'QUESTION') {
      ctrls.push(h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: 'ตัวอย่าง', onclick: function () {
        RLP.qbankPreview.open(it.questionId, (it.question || {}).version, false);
      } }));
    }
    return h('div', { class: 'ex-item' }, h('span', { class: 'ex-no', text: label }), content,
      h('label', { class: 'ex-scorebox' }, score, h('span', { class: 'small muted', text: it.kind === 'POOL' ? 'คะแนน/ข้อ' : 'คะแนน' })),
      h('span', { class: 'row-actions' }, ctrls));
  }

  function move(idx, dir) {
    var j = idx + dir;
    if (j < 0 || j >= st.items.length) return;
    var t = st.items[idx]; st.items[idx] = st.items[j]; st.items[j] = t;
    if (st.items[idx].section !== st.items[j].section) {
      var s = st.items[idx].section; st.items[idx].section = st.items[j].section; st.items[j].section = s;
    }
    markDirty();
  }

  function spreadScore(redraw) {
    var t = workingTotals();
    var full = Number(st.meta.fullScore) || 0;
    if (!t.n || !full) { UI.toast('ต้องมีข้อสอบและคะแนนเต็มก่อน', 'error'); return; }
    var each = full / t.n;
    if (Math.round(each * 4) !== each * 4) {
      UI.toast('แบ่งไม่ลงตัว (' + full + ' ÷ ' + t.n + ' ข้อ) ให้ปรับคะแนนเต็มหรือจำนวนข้อ', 'error');
      return;
    }
    st.items.forEach(function (it) { it.score = each; });
    markDirty(); redraw();
    UI.toast('ตั้งคะแนนข้อละ ' + each + ' แล้ว');
  }

  function defaultScore(q) {
    var sc = st.settings.scoring || {};
    if (sc.mode === 'STANDARD') return Number(sc.standardScore) || 1;
    return q ? (Number(q.defaultScore) || 1) : (Number(sc.standardScore) || 1);
  }

  /** ใส่ข้อจากคลังลงข้อสอบ — คำถามของบทความเดียวกันในตอนเดียวกันต่อท้ายกันเสมอ */
  function addQuestion(q, section) {
    var it = { kind: 'QUESTION', questionId: q.questionId, section: section, score: defaultScore(q),
      question: { questionId: q.questionId, version: q.version, type: q.type, stemText: q.stemText, status: q.status, usage: q.usage,
        skill: q.skill, difficulty: q.difficulty, exposureCount: q.exposureCount, objectiveIds: q.objectiveIds, passageId: q.passageId || '' } };
    var at = -1;
    if (q.passageId) st.items.forEach(function (x, i) {
      if ((x.section || 0) === section && (x.question || {}).passageId === q.passageId) at = i;
    });
    if (at >= 0) st.items.splice(at + 1, 0, it); else st.items.push(it);
  }

  function rememberTitle(passageId, title) {
    if (!passageId) return;
    st.data.passageTitles = st.data.passageTitles || {};
    st.data.passageTitles[passageId] = title || '';
  }

  /* ---------- เพิ่มบทความพร้อมคำถามทั้งชุด ---------- */

  function openPassages(redraw) {
    var box = h('div', null, UI.loading());
    var used = {};
    st.items.forEach(function (it) { if (it.kind === 'QUESTION') used[it.questionId] = true; });
    var nSec = (st.settings.sections || []).length || 1;
    var secSel = nSec > 1 ? UI.select('section', (st.settings.sections || []).map(function (s, i) { return { value: String(i), label: sectionName(i) }; }), '0') : null;
    var sid = st.data.exam.subjectId;
    var m = UI.modal('เพิ่มบทความ', [
      h('p', { class: 'muted', text: 'ใส่บทความพร้อมคำถามที่ "พร้อมใช้" ให้ทั้งชุด นำบางข้อออกภายหลังได้' }),
      secSel ? UI.field('ใส่ในตอน', secSel) : null, box], [{ text: 'ปิด', kind: 'btn-ghost' }]);
    RLP.api.call('passages.list', { subjectId: sid }).then(function (d) {
      UI.clear(box);
      if (!d.items.length) {
        box.appendChild(UI.alert('info', 'รายวิชานี้ยังไม่มีบทความ — เพิ่มได้ที่คลังข้อสอบ ปุ่ม "+ เพิ่มบทความ"'));
        return;
      }
      d.items.forEach(function (p) {
        var btn = h('button', { class: 'btn btn-small btn-primary', type: 'button', text: 'เพิ่ม', disabled: !p.readyCount,
          'aria-label': 'เพิ่ม ' + p.title, onclick: function () { UI.busy(btn, add(p), 'กำลังเพิ่ม…'); } });
        box.appendChild(h('div', { class: 'ex-psgpick' },
          h('div', { class: 'qb-stem' }, h('strong', { lang: 'ru', text: p.title }),
            h('div', { class: 'small muted', lang: 'ru', text: p.excerpt }),
            h('div', { class: 'small', text: p.readyCount ? 'คำถามพร้อมใช้ ' + p.readyCount + ' ข้อ' : 'ยังไม่มีคำถามที่พร้อมใช้' })), btn));
      });
    }).catch(function (x) { UI.clear(box).appendChild(UI.errorBox(x)); });

    function add(p) {
      return RLP.api.call('passages.get', { passageId: p.passageId }).then(function (d) {
        var formal = 0;
        var list = d.questions.filter(function (q) {
          if (q.status !== 'READY' || used[q.questionId]) return false;
          if (st.settings.graded === false && q.usage === 'FORMAL') { formal++; return false; }
          return true;
        });
        if (!list.length) {
          UI.toast(formal ? 'คำถามเป็นข้อทางการ ใช้ในแบบไม่นับคะแนนไม่ได้' : 'คำถามของบทความนี้อยู่ในข้อสอบแล้ว', 'error');
          return;
        }
        rememberTitle(p.passageId, d.passage.title);
        list.forEach(function (q) { addQuestion(q, secSel ? Number(secSel.value) : 0); });
        markDirty(); m.close(); redraw();
        UI.toast('เพิ่มบทความพร้อมคำถาม ' + list.length + ' ข้อแล้ว อย่าลืมกดบันทึก');
      }).catch(function (x) { UI.toast(x.message, 'error'); });
    }
  }

  /* ---------- เลือกข้อจากคลัง ---------- */

  function openPicker(redraw) {
    var f = { page: 1, status: 'READY' };
    var selected = {};
    var used = {};
    st.items.forEach(function (it) { if (it.kind === 'QUESTION') used[it.questionId] = true; });
    var graded = st.settings.graded !== false;
    var listBox = h('div', null, UI.loading());
    var info = h('span', { class: 'muted', text: 'ยังไม่ได้เลือก' });
    var nSec = (st.settings.sections || []).length || 1;
    var secSel = nSec > 1 ? UI.select('section', (st.settings.sections || []).map(function (s, i) { return { value: String(i), label: sectionName(i) }; }), '0') : null;
    var search = h('input', { type: 'search', placeholder: 'ค้นหาโจทย์ / รหัสข้อ', maxlength: 100, 'data-cyr': '1', 'aria-label': 'ค้นหา' });
    var sel = function (key, list, empty) {
      var s = UI.select(key, [{ value: '', label: empty }].concat(list.map(function (x) { return { value: x[0], label: x[1] }; })), '');
      s.setAttribute('aria-label', empty);
      s.addEventListener('change', function () { f[key] = s.value; f.page = 1; fetch(); });
      return s;
    };
    var objs = (st.data.objectives || []).map(function (o) { return [o.objectiveId, o.code]; });
    var bar = h('div', { class: 'filters' }, search,
      sel('type', Q.TYPES.map(function (t) { return [t.value, t.short]; }), 'ทุกประเภท'),
      sel('skill', Q.SKILLS, 'ทุกทักษะ'),
      sel('difficulty', [['1', 'ยาก 1'], ['2', 'ยาก 2'], ['3', 'ยาก 3'], ['4', 'ยาก 4'], ['5', 'ยาก 5']], 'ทุกระดับความยาก'),
      objs.length ? sel('objectiveId', objs, 'ทุกตัวชี้วัด') : null);
    search.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); f.q = search.value.trim(); f.page = 1; fetch(); } });
    var count = function () { var n = Object.keys(selected).length; info.textContent = n ? 'เลือก ' + n + ' ข้อ' : 'ยังไม่ได้เลือก'; };

    function fetch() {
      var p = { subjectId: st.data.exam.subjectId, status: 'READY', page: f.page, pageSize: 50 };
      ['q', 'type', 'skill', 'objectiveId'].forEach(function (k) { if (f[k]) p[k] = f[k]; });
      if (f.difficulty) p.difficulty = Number(f.difficulty);
      UI.clear(listBox).appendChild(UI.loading());
      RLP.api.call('qbank.list', p).then(function (d) {
        UI.clear(listBox);
        if (!d.items.length) {
          var sj = st.data.subject || {};
          listBox.appendChild(UI.alert('info', 'คลังของรายวิชา ' + (sj.subjectCode || '') + ' ' + (sj.nameTH || '') +
            ' ไม่มีข้อที่พร้อมใช้' + (f.q || f.type || f.skill || f.difficulty || f.objectiveId ? 'ตรงกับตัวกรอง' : '') +
            ' — ข้อสอบนี้เลือกได้เฉพาะข้อในคลังของรายวิชาเดียวกัน (ข้อที่เป็นร่างต้องตั้งเป็น "พร้อมใช้" ก่อน)'));
          return;
        }
        d.items.forEach(function (q) {
          var blocked = used[q.questionId] ? 'อยู่ในข้อสอบแล้ว' : (!graded && q.usage === 'FORMAL' ? 'ข้อทางการ ใช้ในแบบไม่นับคะแนนไม่ได้' : '');
          var cb = h('input', { type: 'checkbox', checked: !!selected[q.questionId], disabled: !!blocked, 'aria-label': 'เลือก ' + q.questionId });
          cb.addEventListener('change', function () { if (cb.checked) selected[q.questionId] = q; else delete selected[q.questionId]; count(); });
          listBox.appendChild(h('label', { class: 'ex-pick' + (blocked ? ' muted' : '') }, cb,
            h('span', null, q.passageId ? h('span', { class: 'small', lang: 'ru', text: '📖 ' + (q.passageTitle || '') + ' · ' }) : null,
              h('span', { lang: 'ru', text: q.stemText || '(ไม่มีโจทย์)' }),
              h('span', { class: 'small muted', text: ' · ' + Q.typeLabel(q.type, true) + ' · ' + Q.label(Q.SKILLS, q.skill) +
                (q.difficulty ? ' · ยาก ' + q.difficulty : '') + ' · ' + q.defaultScore + ' คะแนน' }),
              q.usage === 'FORMAL' ? [' ', UI.badge('ทางการ', 'info')] : null,
              q.exposureWarn ? [' ', UI.badge('ใช้แล้ว ' + q.exposureCount + ' ครั้ง', 'warn')] : null,
              blocked ? h('span', { class: 'small', text: ' — ' + blocked }) : null)));
        });
        var pages = Math.max(1, Math.ceil(d.total / d.pageSize));
        if (pages > 1) listBox.appendChild(h('div', { class: 'pager' },
          h('button', { class: 'btn btn-small', type: 'button', text: '‹', disabled: d.page <= 1, onclick: function () { f.page--; fetch(); } }),
          h('span', { text: 'หน้า ' + d.page + ' / ' + pages + ' (' + d.total + ' ข้อ)' }),
          h('button', { class: 'btn btn-small', type: 'button', text: '›', disabled: d.page >= pages, onclick: function () { f.page++; fetch(); } })));
      }).catch(function (x) { UI.clear(listBox).appendChild(UI.errorBox(x)); });
    }

    var section = function () { return secSel ? Number(secSel.value) : 0; };
    UI.modal('เลือกข้อจากคลัง (เฉพาะข้อที่พร้อมใช้)', [bar, secSel ? UI.field('ใส่ในตอน', secSel) : null, h('div', { class: 'bulk-bar' }, info), listBox], [
      { text: 'ยกเลิก', kind: 'btn-ghost' },
      st.advanced ? { text: 'ใช้เป็นกฎสุ่ม…', onClick: function (close) {
        var ids = Object.keys(selected);
        if (ids.length < 2) { UI.toast('เลือกอย่างน้อย 2 ข้อเพื่อสุ่ม', 'error'); return; }
        close();
        openPool({ kind: 'POOL', pick: 1, score: defaultScore(null), section: section(), filter: {}, questionIds: ids, _new: true }, redraw);
      } } : null,
      { text: 'เพิ่มข้อที่เลือก', kind: 'btn-primary', onClick: function (close) {
        var ids = Object.keys(selected);
        if (!ids.length) { UI.toast('ยังไม่ได้เลือกข้อ', 'error'); return; }
        ids.forEach(function (id) {
          rememberTitle(selected[id].passageId, selected[id].passageTitle);
          addQuestion(selected[id], section());
        });
        markDirty(); close(); redraw();
        UI.toast('เพิ่ม ' + ids.length + ' ข้อแล้ว อย่าลืมกดบันทึก');
      } }]);
    fetch();
  }

  /* ---------- กฎสุ่ม ---------- */

  function openPool(existing, redraw) {
    var isNew = !existing || existing._new;
    var it = existing ? clone(existing) : { kind: 'POOL', pick: 5, score: defaultScore(null), section: 0, filter: {}, questionIds: [] };
    delete it._new;
    var f = it.filter = it.filter || {};
    var byIds = it.questionIds && it.questionIds.length;
    var countBox = h('div', { class: 'alert alert-info', 'aria-live': 'polite', text: 'กำลังนับ…' });
    var timer = null;
    var recount = function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        var p = { examId: st.examId, filter: cleanFilter(f) };
        if (byIds) p.questionIds = it.questionIds;
        if (it.itemId) p.excludeItemId = it.itemId;
        RLP.api.call('exams.poolCount', p).then(function (d) {
          var pick = Number(it.pick) || 1;
          countBox.className = 'alert ' + (d.available < pick ? 'alert-error' : d.available < 2 * pick ? 'alert-warn' : 'alert-ok');
          UI.clear(countBox);
          UI.append(countBox, [
            h('div', { text: 'ตรงเงื่อนไข ' + d.matched + ' ข้อ · ใช้สุ่มได้ ' + d.available + ' ข้อ · ต้องการ ' + pick + ' ข้อ' }),
            h('div', { class: 'small', text: d.available < pick ? 'คลังไม่พอ เผยแพร่ไม่ได้' :
              d.available < 2 * pick ? 'คลังเล็ก นักเรียนจะได้ข้อซ้ำกันมาก ควรมีอย่างน้อย ' + (2 * pick) + ' ข้อ' : 'คลังพอสำหรับสุ่ม' }),
            h('div', { class: 'small muted', text: 'ไม่นับข้อร่าง/เลิกใช้/ข้อที่เลือกเองในข้อสอบนี้แล้ว' + (st.settings.graded === false ? '/ข้อทางการ' : '') })]);
        }).catch(function (x) { UI.clear(countBox); countBox.className = 'alert alert-error'; countBox.textContent = x.message; });
      }, 400);
    };
    var numIn = function (obj, key, min, max, step) {
      var i = h('input', { type: 'number', min: min, max: max, step: step || 1, inputmode: step ? 'decimal' : 'numeric', value: obj[key] || '' });
      i.addEventListener('input', function () { obj[key] = i.value === '' ? null : Number(i.value); recount(); });
      return i;
    };
    var nSec = (st.settings.sections || []).length || 1;
    var secSel = UI.select('section', (st.settings.sections || [{}]).map(function (s, i) { return { value: String(i), label: sectionName(i) || 'ตอนที่ ' + (i + 1) }; }), String(it.section || 0));
    secSel.addEventListener('change', function () { it.section = Number(secSel.value); });
    var parts = [
      h('div', { class: 'grid-2' },
        UI.field('จำนวนข้อที่สุ่มให้นักเรียนแต่ละคน', numIn(it, 'pick', 1, 200)),
        UI.field('คะแนนต่อข้อ', numIn(it, 'score', 0.25, 100, 0.25)),
        nSec > 1 ? UI.field('ตอน', secSel) : null)];
    if (byIds) {
      parts.push(UI.alert('info', 'สุ่มจากข้อที่เลือกไว้ ' + it.questionIds.length + ' ข้อ'));
    } else {
      var skill = UI.select('skill', [{ value: '', label: 'ทุกทักษะ' }].concat(Q.SKILLS.map(function (s) { return { value: s[0], label: s[1] }; })), f.skill || '');
      skill.addEventListener('change', function () { f.skill = skill.value; recount(); });
      var types = h('div', { class: 'filters' }, Q.TYPES.map(function (t) {
        var cb = h('input', { type: 'checkbox', checked: (f.types || []).indexOf(t.value) >= 0 });
        cb.addEventListener('change', function () {
          f.types = (f.types || []).filter(function (x) { return x !== t.value; });
          if (cb.checked) f.types.push(t.value);
          recount();
        });
        return h('label', { class: 'check' }, cb, t.short);
      }));
      var objs = (st.data.objectives || []).filter(function (o) { return o.status === 'ACTIVE' || (f.objectiveIds || []).indexOf(o.objectiveId) >= 0; });
      var objBox = objs.length ? h('div', { class: 'qe-objs' }, objs.map(function (o) {
        var cb = h('input', { type: 'checkbox', checked: (f.objectiveIds || []).indexOf(o.objectiveId) >= 0 });
        cb.addEventListener('change', function () {
          f.objectiveIds = (f.objectiveIds || []).filter(function (x) { return x !== o.objectiveId; });
          if (cb.checked) f.objectiveIds.push(o.objectiveId);
          recount();
        });
        return h('label', { class: 'check' }, cb, h('span', null, h('strong', { class: 'mono', text: o.code }), ' ', o.description));
      })) : h('p', { class: 'muted small', text: 'รายวิชานี้ยังไม่มีตัวชี้วัด' });
      var txt = function (key, ph) {
        var i = h('input', { type: 'text', maxlength: 100, value: f[key] || '', placeholder: ph });
        i.addEventListener('input', function () { f[key] = i.value.trim(); recount(); });
        return i;
      };
      parts.push(h('h3', { text: 'เงื่อนไขของข้อที่จะสุ่ม' }),
        h('div', { class: 'grid-2' }, UI.field('ทักษะ', skill),
          UI.field('ความยากตั้งแต่', numIn(f, 'difficultyMin', 1, 5)), UI.field('ถึง', numIn(f, 'difficultyMax', 1, 5)),
          UI.field('หน่วย (ตรงตามคลัง)', txt('unit', 'เว้นว่าง = ทุกหน่วย')), UI.field('บทเรียน', txt('lesson', 'เว้นว่าง = ทุกบท'))),
        h('div', { class: 'field' }, h('label', { text: 'ประเภทข้อ (ไม่เลือก = ทุกประเภท)' }), types),
        h('div', { class: 'field' }, h('label', { text: 'ตัวชี้วัด (ไม่เลือก = ทุกตัว)' }), objBox));
    }
    parts.push(countBox,
      h('p', { class: 'hint', text: 'ข้อในบทอ่าน/บทฟังเดียวกันจะถูกสุ่มมาทั้งบทและอยู่ติดกัน ถ้าตรงหลายกฎ จะนับในกฎแรก' }));
    UI.modal(isNew ? 'เพิ่มกฎสุ่ม' : 'แก้กฎสุ่ม', parts, [
      { text: 'ยกเลิก', kind: 'btn-ghost' },
      { text: isNew ? 'เพิ่มกฎ' : 'ใช้กฎนี้', kind: 'btn-primary', onClick: function (close) {
        if (!(it.pick >= 1)) { UI.toast('กรุณาระบุจำนวนข้อที่สุ่ม', 'error'); return; }
        if (!(it.score > 0)) { UI.toast('กรุณาระบุคะแนนต่อข้อ', 'error'); return; }
        it.filter = cleanFilter(f);
        if (isNew) st.items.push(it);
        else {
          var i = st.items.indexOf(existing);
          if (i >= 0) { delete it.available; st.items[i] = it; }
        }
        markDirty(); close(); redraw();
      } }]);
    recount();
  }

  function cleanFilter(f) {
    var o = {};
    Object.keys(f || {}).forEach(function (k) {
      var v = f[k];
      if (v === '' || v === null || v === undefined) return;
      if (Array.isArray(v) && !v.length) return;
      o[k] = v;
    });
    if (o.difficultyMin && o.difficultyMax && o.difficultyMin > o.difficultyMax) { var t = o.difficultyMin; o.difficultyMin = o.difficultyMax; o.difficultyMax = t; }
    return o;
  }

  /* ============================ แท็บ: ตั้งค่า / ตรวจ / ดูแบบนักเรียน ============================ */

  function tabSettings(body) {
    if (st.resetSettings) body.appendChild(UI.alert('warn', 'เลือกให้คืนค่าตั้งต้นของประเภทใหม่แล้ว ค่าที่แสดงจะเปลี่ยนหลังกดบันทึก'));
    body.appendChild(RLP.examSettings.form(st.settings, { readOnly: st.readOnly || st.resetSettings, meta: st.meta, onChange: markDirty, advanced: st.advanced,
      onReset: function () {
        st.resetSettings = true; markDirty(); draw();
        UI.toast('จะคืนค่าตั้งต้นตามประเภทเมื่อกดบันทึก');
      } }));
  }

  function tabCheck(body) {
    var box = h('div', null, UI.loading('กำลังตรวจ…'));
    UI.append(body, [st.dirty ? UI.alert('warn', 'ผลตรวจนี้มาจากฉบับที่บันทึกล่าสุด กด "บันทึก" เพื่อตรวจการแก้ไขล่าสุด') : null, box]);
    if (st.viewVersion) {
      UI.clear(box).appendChild(UI.alert('info', 'Version ' + st.viewVersion + ' เผยแพร่แล้ว ผ่านการตรวจตอนเผยแพร่'));
      return;
    }
    RLP.api.call('exams.check', { examId: st.examId }).then(function (c) {
      st.check = c;
      UI.clear(box).appendChild(RLP.examSettings.checkView(c, { onFix: st.readOnly ? null : applyFix }));
    }).catch(function (x) { UI.clear(box).appendChild(UI.errorBox(x)); });
  }

  function tabPreview(body) {
    var sets = (st.settings.randomize || {}).sets || [];
    var choice = UI.select('setLabel', [{ value: '', label: 'สุ่มใหม่ (เหมือนนักเรียน 1 คน)' }].concat(
      sets.map(function (L) { return { value: L, label: 'ชุด ' + L }; })), '');
    choice.setAttribute('aria-label', 'ชุดข้อสอบ');
    var out = h('div');
    var go = function (btn) {
      var p = { examId: st.examId };
      if (st.viewVersion) p.version = st.viewVersion;
      if (choice.value) p.setLabel = choice.value;
      UI.clear(out).appendChild(UI.loading('กำลังสร้างฉบับตัวอย่าง…'));
      var pr = RLP.api.call('exams.preview', p).then(function (d) { st.previewed = true; UI.clear(out).appendChild(paper(d)); })
        .catch(function (x) { UI.clear(out).appendChild(UI.errorBox(x)); });
      if (btn) UI.busy(btn, pr);
    };
    UI.append(body, [
      h('div', { class: 'card no-print' },
        st.dirty ? UI.alert('warn', 'ตัวอย่างนี้ใช้ฉบับที่บันทึกล่าสุด') : null,
        h('div', { class: 'filters' }, choice,
          h('button', { class: 'btn btn-primary', type: 'button', text: 'แสดงตัวอย่าง', onclick: function (ev) { go(ev.currentTarget); } }),
          h('button', { class: 'btn', type: 'button', text: 'พิมพ์', onclick: function () { window.print(); } }),
          RLP.cyr.toggleButton()),
        h('p', { class: 'hint', text: 'ใช้ตัวสุ่มเดียวกับวันสอบจริง ไม่มีเฉลย ลองตอบได้แต่ไม่บันทึก · ตัวอย่างแสดงทุกข้อในหน้าเดียว (วันสอบจริงแสดงตามที่ตั้งค่า)' })),
      out]);
    go(null);
  }

  /** กระดาษข้อสอบตัวอย่าง */
  function paper(d) {
    var hd = d.header || {};
    var showHead = st.settings.header || {};
    var secs = d.sections || [];
    var blocks = [];
    var lastSec = -1;
    d.items.forEach(function (it) {
      if (it.section !== lastSec && (secs.length > 1 || (secs[it.section] && secs[it.section].name))) {
        var s = secs[it.section] || {};
        blocks.push(h('h2', { class: 'ex-paper-sec', text: s.name || ('ตอนที่ ' + (it.section + 1)) }));
        if (s.instructions) blocks.push(h('p', { class: 'muted', lang: 'ru', text: s.instructions }));
      }
      lastSec = it.section;
      if (it.passage) blocks.push(RLP.passage.box(it.passage, 'อ่านบทความแล้วตอบคำถาม ' + RLP.passage.range(it.no, it.passage.count)));
      var r = Q.render(it.view, { name: 'pv' + it.no });
      blocks.push(h('div', { class: 'ex-paper-q' },
        h('div', { class: 'ex-paper-no' }, h('strong', { text: 'ข้อ ' + it.no }), h('span', { class: 'small muted', text: it.view.score + ' คะแนน' })),
        r.el));
    });
    return h('div', { class: 'card ex-paper' },
      h('div', { class: 'ex-paper-head' },
        showHead.showSchool !== false ? h('div', { text: hd.school }) : null,
        h('div', null, h('strong', { text: d.title })),
        h('div', { class: 'small', text: [hd.subjectCode + ' ' + hd.subjectName, hd.gradeLevel, hd.line1].filter(function (x) { return x && x.trim(); }).join(' · ') }),
        showHead.showTeacher !== false && hd.teachers && hd.teachers.length ? h('div', { class: 'small', text: 'ครูผู้สอน ' + hd.teachers.join(', ') }) : null,
        h('div', { class: 'small muted', text: 'เวลา ' + d.durationMin + ' นาที · ' + d.itemCount + ' ข้อ · คะแนนเต็ม ' + d.fullScore +
          (d.setLabel ? ' · ชุด ' + d.setLabel : '') + ' · v' + d.version })),
      d.instructions ? h('div', { class: 'alert alert-info', lang: 'ru', text: d.instructions }) : null,
      blocks);
  }

  /* ============================ บันทึก / เผยแพร่ ============================ */

  function savePayload() {
    var m = st.meta, s = st.settings;
    var p = { examId: st.examId, rev: st.rev, title: (m.title || '').trim(), examType: m.examType, attemptPolicy: m.attemptPolicy };
    if (!autoFull() && m.fullScore !== null && m.fullScore !== '') p.fullScore = Number(m.fullScore);
    if (m.durationMin !== null && m.durationMin !== '') p.durationMin = Number(m.durationMin);
    if ((m.description || '').trim()) p.description = m.description; else p.clear = ['description'];
    if ((m.instructions || '').trim()) p.instructions = m.instructions; else (p.clear = p.clear || []).push('instructions');
    if (st.resetSettings) {
      p.resetSettings = true;
      p.settings = { header: s.header, sections: s.sections };
    } else {
      p.settings = { graded: s.graded !== false, header: s.header, sections: s.sections, scoring: s.scoring, randomize: s.randomize,
        defaults: s.defaults, retake: s.retake, security: s.security, results: s.results };
    }
    p.items = st.items.map(function (it) {
      var x = { kind: it.kind, section: it.section || 0, score: Number(it.score) || 0 };
      if (it.itemId) x.itemId = it.itemId;
      if (it.kind === 'QUESTION') x.questionId = it.questionId;
      else {
        x.pick = Number(it.pick) || 1;
        x.filter = cleanFilter(it.filter);
        if (it.questionIds && it.questionIds.length) x.questionIds = it.questionIds;
      }
      return x;
    });
    return p;
  }

  /** บันทึก → Promise (resolve เมื่อสำเร็จ) */
  function save(btn) {
    if (!st.meta.title || !String(st.meta.title).trim()) {
      UI.toast('กรุณากรอกชื่อข้อสอบ', 'error');
      st.tab = 'general'; draw();
      return Promise.reject(new Error('no title'));
    }
    var pr = RLP.api.call('exams.save', savePayload(), { idemKey: RLP.api.newIdemKey() }).then(function (r) {
      st.dirty = false;
      st.check = r.check;
      var errs = r.check && r.check.errors ? r.check.errors.length : 0;
      UI.toast(errs ? 'บันทึกแล้ว (ยังมี ' + errs + ' จุดที่ต้องแก้ก่อนเผยแพร่ ดูแท็บ ตรวจก่อนเผยแพร่)' : 'บันทึกแล้ว');
      return reload();
    }).catch(function (x) {
      if (x.code === 'CONFLICT') {
        UI.modal('บันทึกไม่ได้', [UI.errorBox(x),
          h('p', { text: 'การแก้ไขของคุณยังอยู่ในหน้านี้ ถ้าโหลดใหม่จะเห็นงานล่าสุดของครูอีกคน แล้วต้องแก้ซ้ำ' })], [
          { text: 'อยู่หน้านี้ต่อ', kind: 'btn-ghost' },
          { text: 'โหลดใหม่', kind: 'btn-primary', onClick: function (c) { c(); reload(); } }]);
      } else {
        UI.modal('บันทึกไม่ได้', UI.errorBox(x), [{ text: 'ปิด', kind: 'btn-primary' }]);
      }
      throw x;
    });
    if (btn) UI.busy(btn, pr.catch(function () {}), 'กำลังบันทึก…');
    return pr;
  }

  function openPublish() {
    var start = st.dirty ? save(null) : Promise.resolve();
    start.then(function () {
      return RLP.api.call('exams.check', { examId: st.examId });
    }).then(function (c) {
      var note = h('input', { type: 'text', maxlength: 300, placeholder: 'หมายเหตุ เช่น ใช้สอบ ม.4/1 (ไม่บังคับ)' });
      var e = st.data.exam;
      var content = [RLP.examSettings.checkView(c, { onFix: function (fx) { pm && pm.close(); applyFix(fx); } })];
      var pm = null;
      if (!c.errors.length) {
        content.push(UI.alert('info', 'เมื่อเผยแพร่แล้ว Version ' + e.currentVersion + ' จะถูกล็อกถาวร แก้ภายหลังได้โดยสร้าง Version ใหม่ ' +
          '(รอบสอบที่ใช้ Version นี้ไม่เปลี่ยนตาม) — การมอบหมายให้กลุ่มเรียนทำในขั้นถัดไป'));
        content.push(UI.field('หมายเหตุ Version', note));
      }
      var buttons = [{ text: 'ปิด', kind: 'btn-ghost' }];
      if (!c.errors.length) buttons.push({ text: 'เผยแพร่ Version ' + e.currentVersion, kind: 'btn-primary', onClick: function (close) {
        RLP.api.call('exams.publish', { examId: st.examId, rev: st.rev, note: note.value.trim() }, { idemKey: RLP.api.newIdemKey() }).then(function (r) {
          close();
          UI.toast('เผยแพร่ Version ' + r.version + ' แล้ว');
          reload();
        }).catch(function (x) { UI.modal('เผยแพร่ไม่ได้', UI.errorBox(x), [{ text: 'ปิด', kind: 'btn-primary' }]); });
      } });
      pm = UI.modal(c.errors.length ? 'ยังเผยแพร่ไม่ได้' : 'เผยแพร่ข้อสอบ', content, buttons);
    }).catch(function (x) { if (x && x.code) UI.toast(x.message, 'error'); });
  }

  /** ปุ่มแก้จากผลตรวจ: ตั้งคะแนนเต็ม / ลบช่อง แล้วบันทึกทันที */
  function applyFix(fx) {
    if (fx.action === 'SET_FULL') {
      st.meta.fullScore = fx.value;
    } else if (fx.action === 'REMOVE_SLOT') {
      if (fx.slot >= 1 && fx.slot <= st.items.length) st.items.splice(fx.slot - 1, 1);
    } else return;
    st.dirty = true;
    save(null).then(function () { st.tab = 'check'; }).catch(function () {});
  }

  function discardDraft() {
    var e = st.data.exam;
    UI.askReason('ทิ้งร่าง Version ' + e.currentVersion, 'การแก้ไขทั้งหมดในร่างนี้จะหายไป กลับไปใช้ Version ' + e.publishedVersion + ' (บันทึกในประวัติ)', 'ทิ้งร่าง').then(function (reason) {
      if (!reason) return;
      st.dirty = false;
      RLP.api.call('exams.discardDraft', { examId: st.examId, reason: reason }).then(function () {
        UI.toast('ทิ้งร่างแล้ว'); reload();
      }).catch(function (x) { UI.toast(x.message, 'error'); });
    });
  }

  function openVersions() {
    var box = h('div', null, UI.loading());
    var m = UI.modal('ประวัติ Version', box, [{ text: 'ปิด', kind: 'btn-primary' }]);
    RLP.api.call('exams.versions', { examId: st.examId }).then(function (d) {
      UI.clear(box);
      if (d.hasDraft) box.appendChild(UI.alert('info', 'Version ' + d.currentVersion + ' เป็นร่าง (ยังไม่เผยแพร่)'));
      box.appendChild(UI.table([
        { label: 'Version', get: function (v) { return 'v' + v.version; } },
        { label: 'เผยแพร่เมื่อ', get: function (v) { return h('span', null, RLP.util.thaiDateTime(v.lockedAt), h('div', { class: 'small muted', text: v.lockedByName })); } },
        { label: 'ข้อ / คะแนน', get: function (v) { return v.itemCount + ' ข้อ / ' + v.fullScore; } },
        { label: 'หมายเหตุ', get: function (v) { return v.note || '-'; } },
        { label: '', get: function (v) {
          return h('a', { class: 'btn btn-small', href: '#exam/' + encodeURIComponent(st.examId) + '/v/' + v.version, text: 'ดู', onclick: function () { m.close(); } });
        } }], d.items, 'ยังไม่เคยเผยแพร่'));
    }).catch(function (x) { UI.clear(box).appendChild(UI.errorBox(x)); });
  }

  function openTemplate() {
    if (st.dirty) { UI.toast('กรุณาบันทึกก่อน แม่แบบใช้ฉบับที่บันทึกแล้ว', 'error'); return; }
    var name = h('input', { type: 'text', name: 'name', maxlength: 100, value: st.meta.title });
    var shared = h('input', { type: 'checkbox' });
    var err = h('div');
    UI.modal('บันทึกเป็นแม่แบบ', [UI.field('ชื่อแม่แบบ', name),
      h('label', { class: 'check' }, shared, 'แชร์ให้ครูคนอื่นใช้'),
      h('p', { class: 'hint', text: 'แม่แบบเก็บค่าตั้ง ตอน คะแนน และกฎสุ่ม รวมถึงข้อที่เลือกเอง (ใช้ได้เฉพาะรายวิชาเดียวกัน)' }), err], [
      { text: 'ยกเลิก', kind: 'btn-ghost' },
      { text: 'บันทึกแม่แบบ', kind: 'btn-primary', onClick: function (close) {
        if (!name.value.trim()) { name.focus(); return; }
        RLP.api.call('exams.templates.save', { name: name.value.trim(), fromExamId: st.examId, shared: shared.checked }).then(function () {
          close(); UI.toast('บันทึกแม่แบบแล้ว');
        }).catch(function (x) { UI.clear(err).appendChild(UI.errorBox(x)); });
      } }]);
  }

  RLP.router.add('exam', { render: render, perm: 'qbank.view', mode: 'read', staffOnly: true });
})();
