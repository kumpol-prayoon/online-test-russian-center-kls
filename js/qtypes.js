/**
 * qtypes.js — ประเภทข้อสอบ: ฟอร์มแก้ไขของครู + การแสดงข้อสอบแบบที่นักเรียนเห็น
 * ---------------------------------------------------------------
 * RLP.qtypes.editor(type, data, opts)  → { el, collect() }   ฟอร์มส่วนเฉพาะประเภท (ตัวเลือก/เฉลย)
 * RLP.qtypes.render(view, opts)        → { el, getAnswer() }  แสดงข้อสอบจาก "มุมมองนักเรียน" (ไม่มีเฉลย)
 * RLP.qtypes.localView(type, content)  → view                   มุมมองนักเรียนจากฟอร์ม (ดูตัวอย่างก่อนบันทึก)
 *
 * หลักความปลอดภัย:
 * - หน้านี้เป็นของครู เฉลยในฟอร์มมาจาก Server เฉพาะผู้มีสิทธิ์ answerKey.view
 * - ฟังก์ชัน render() ใช้ได้กับหน้าสอบของนักเรียน (Prompt 6) เพราะรับเฉพาะ view ที่ไม่มีเฉลย
 * - Server ตรวจทุกอย่างซ้ำ (ประเภท จำนวนตัวเลือก เฉลยครบ) หน้าเว็บตรวจเพื่อความสะดวกเท่านั้น
 * - ID ตัวเลือกใหม่ในหน้าเว็บเป็น ID ชั่วคราว (เช่น n3) Server สร้าง ID จริงให้
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h;
  var T = RLP.qtypes = {};

  /** ค่าจำกัด (ตรงกับ CONFIG.QBANK ของ Backend — Server ตรวจซ้ำ) */
  var LIM = T.LIMITS = { MIN_CHOICES: 2, MAX_CHOICES: 8, MAX_PAIRS: 10, MAX_RIGHT_EXTRA: 4, MAX_BLANKS: 10,
    MAX_ACCEPTED: 10, MAX_ORDER_ITEMS: 10, SHORT_MAX_LENGTH: 200, OPTION_MAX: 300, ANSWER_MAX: 100 };

  T.TYPES = [
    { value: 'MC_SINGLE', label: 'ปรนัย (ตอบได้ 1 ข้อ)', short: 'ปรนัย' },
    { value: 'MC_MULTI', label: 'ปรนัยหลายคำตอบ', short: 'หลายคำตอบ' },
    { value: 'TRUE_FALSE', label: 'ถูก / ผิด', short: 'ถูก/ผิด' },
    { value: 'MATCHING', label: 'จับคู่', short: 'จับคู่' },
    { value: 'FILL_BLANK', label: 'เติมคำในช่องว่าง', short: 'เติมคำ' },
    { value: 'SHORT_ANSWER', label: 'ตอบสั้น', short: 'ตอบสั้น' },
    { value: 'ORDERING', label: 'เรียงลำดับ', short: 'เรียงลำดับ' }
  ];
  T.typeLabel = function (v, short) {
    for (var i = 0; i < T.TYPES.length; i++) if (T.TYPES[i].value === v) return short ? T.TYPES[i].short : T.TYPES[i].label;
    return v || '-';
  };
  T.SKILLS = [['LISTENING', 'ฟัง'], ['SPEAKING', 'พูด'], ['READING', 'อ่าน'], ['WRITING', 'เขียน'],
    ['GRAMMAR', 'ไวยากรณ์'], ['VOCABULARY', 'คำศัพท์']];
  T.BLOOMS = [['REMEMBER', 'จำ'], ['UNDERSTAND', 'เข้าใจ'], ['APPLY', 'นำไปใช้'], ['ANALYZE', 'วิเคราะห์']];
  T.USAGES = [['PRACTICE', 'ฝึกหัด'], ['FORMAL', 'สอบทางการ']];
  T.STATUSES = [['DRAFT', 'ร่าง', 'gray'], ['READY', 'พร้อมใช้', 'ok'], ['RETIRED', 'เลิกใช้', 'error']];
  T.label = function (list, v) {
    for (var i = 0; i < list.length; i++) if (list[i][0] === v) return list[i][1];
    return v || '-';
  };
  T.statusBadge = function (v) {
    for (var i = 0; i < T.STATUSES.length; i++) if (T.STATUSES[i][0] === v) return UI.badge(T.STATUSES[i][1], T.STATUSES[i][2]);
    return UI.badge(v || '-', 'gray');
  };

  var LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  var TH_LETTERS = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ', 'ช', 'ซ'];
  var tmpSeq = 0;
  function tmpId() { tmpSeq++; return 'n' + tmpSeq; }

  /** ช่องข้อความที่ใช้แป้นรัสเซียได้ */
  function textInput(value, max, placeholder) {
    return h('input', { type: 'text', value: value || '', maxlength: max || LIM.OPTION_MAX, placeholder: placeholder || '',
      'data-cyr': '1', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  }
  function check(label, checked) {
    var cb = h('input', { type: 'checkbox', checked: !!checked });
    return { el: h('label', { class: 'check' }, cb, label), input: cb };
  }
  function smallBtn(text, onClick, cls, title) {
    return h('button', { type: 'button', class: 'btn btn-small ' + (cls || 'btn-ghost'), text: text, title: title || null,
      'aria-label': title || null, onclick: onClick });
  }
  function errSlot(name) { return h('div', { class: 'field-error', 'data-for': name }); }
  /** แถวที่มีข้อความ (แถวว่างทั้งแถวไม่ส่งไป Server) */
  function filled(rows, field) {
    return rows.filter(function (r) { return r[field || 'text'].value.trim() !== ''; });
  }
  function splitAlt(s) {
    return String(s || '').split(/\||\n/).map(function (x) { return x.trim(); }).filter(function (x) { return x; });
  }

  /* ============================ ตัวเลือกการเทียบคำตอบข้อความ ============================ */

  function normalizeBox(n) {
    n = n || {};
    var d = function (k, def) { return n[k] === undefined ? def : n[k]; };
    var ic = check('ไม่สนตัวพิมพ์ใหญ่/เล็ก', d('ignoreCase', true));
    var ts = check('ไม่สนช่องว่างเกิน', d('trimSpaces', true));
    var yo = check('ถือว่า ё = е', d('yoAsE', true));
    var st = check('ไม่สนเครื่องหมายเน้นเสียง (´)', d('ignoreStress', true));
    var ll = UI.select('latinLookalike', [
      { value: 'FLAG', label: 'ตรวจว่าถูก แต่ให้ครูยืนยัน (แนะนำ)' },
      { value: 'CONVERT', label: 'แปลงเป็นตัวรัสเซียแล้วตรวจตามปกติ' },
      { value: 'OFF', label: 'ไม่แปลง (นับว่าผิด)' }], d('latinLookalike', 'FLAG'));
    var el = h('details', { class: 'qt-normalize' },
      h('summary', { text: 'วิธีเทียบคำตอบ (Cyrillic)' }),
      h('div', { class: 'checks' }, ic.el, ts.el, yo.el, st.el),
      UI.field('ถ้านักเรียนพิมพ์ตัวอักษรละตินที่หน้าตาเหมือนรัสเซีย (เช่น a, o, p, c)', ll));
    return { el: el, collect: function () {
      return { ignoreCase: ic.input.checked, trimSpaces: ts.input.checked, yoAsE: yo.input.checked,
        ignoreStress: st.input.checked, latinLookalike: ll.value };
    } };
  }

  /* ============================ ฟอร์มตามประเภท ============================ */

  /**
   * @param {string} type
   * @param {Object} data { options, key, scoring, normalize } จากข้อเดิม (ไม่มี = ข้อใหม่)
   * @param {Object} opts { stemInput: textarea โจทย์ (ใช้กับเติมคำ) }
   */
  T.editor = function (type, data, opts) {
    data = data || {};
    opts = opts || {};
    switch (type) {
      case 'MC_SINGLE': case 'MC_MULTI': return choiceEditor(type, data);
      case 'TRUE_FALSE': return tfEditor(data);
      case 'MATCHING': return matchingEditor(data);
      case 'FILL_BLANK': return fillEditor(data, opts.stemInput);
      case 'SHORT_ANSWER': return shortEditor(data);
      case 'ORDERING': return orderingEditor(data);
    }
    return { el: UI.alert('error', 'ประเภทนี้ยังไม่เปิดใช้'), collect: function () { return {}; } };
  };

  /** ปรนัยตอบเดียว / หลายคำตอบ */
  function choiceEditor(type, data) {
    var multi = type === 'MC_MULTI';
    var o = data.options || {}, key = data.key || {}, sc = data.scoring || {};
    var group = 'qc' + RLP.util.randomId(6);
    var rows = [];
    var list = h('div', { class: 'qt-list' });
    var addBtn = smallBtn('+ เพิ่มตัวเลือก', function () { addRow({ text: '' }); focusLast(); }, 'btn');

    function addRow(c, isCorrect) {
      var r = { id: c.id || tmpId() };
      r.mark = h('input', { type: multi ? 'checkbox' : 'radio', name: group, checked: !!isCorrect,
        'aria-label': 'คำตอบที่ถูก' });
      r.text = textInput(c.text, LIM.OPTION_MAX, 'ข้อความตัวเลือก');
      r.fixed = h('input', { type: 'checkbox', checked: !!c.fixed, title: 'ไม่สลับตำแหน่งตัวเลือกนี้' });
      r.letter = h('span', { class: 'qt-letter' });
      r.el = h('div', { class: 'qt-row' }, r.letter, h('label', { class: 'qt-mark', title: 'คำตอบที่ถูก' }, r.mark), r.text,
        h('label', { class: 'check small', title: 'ไม่สลับตำแหน่ง (เช่น "ถูกทุกข้อ")' }, r.fixed, 'ตรึง'),
        smallBtn('✕', function () {
          if (rows.length <= LIM.MIN_CHOICES) { UI.toast('ต้องมีอย่างน้อย ' + LIM.MIN_CHOICES + ' ตัวเลือก', 'error'); return; }
          rows.splice(rows.indexOf(r), 1); list.removeChild(r.el); refresh();
        }, 'btn-ghost', 'ลบตัวเลือกนี้'));
      rows.push(r); list.appendChild(r.el); refresh();
    }
    function refresh() {
      rows.forEach(function (r, i) { r.letter.textContent = LETTERS[i] + '.'; });
      addBtn.disabled = rows.length >= LIM.MAX_CHOICES;
    }
    function focusLast() { if (rows.length) rows[rows.length - 1].text.focus(); }

    var correct = key.correct || [];
    var initial = o.choices && o.choices.length ? o.choices : [{}, {}, {}, {}];
    initial.forEach(function (c) { addRow(c, correct.indexOf(c.id) >= 0); });

    var shuffle = check('สลับลำดับตัวเลือกให้นักเรียนแต่ละคน', o.shuffle !== false);
    var partial = multi ? check('ให้คะแนนบางส่วน (ตามจำนวนตัวเลือกที่ถูก)', sc.mode === 'PARTIAL') : null;
    var penalty = multi ? check('เลือกผิดหักคะแนน (ต่ำสุด 0)', sc.wrongPenalty !== false) : null;

    var el = h('div', { class: 'qt-editor' },
      h('h3', { text: 'ตัวเลือก' }),
      h('p', { class: 'hint', text: multi ? 'ติ๊กช่องหน้าตัวเลือกที่ถูก (ถูกได้หลายตัว)' : 'กดวงกลมหน้าตัวเลือกที่ถูก 1 ตัว' }),
      list, errSlot('choices'), errSlot('correct'), addBtn,
      h('div', { class: 'checks qt-opts' }, shuffle.el, partial ? partial.el : null, penalty ? penalty.el : null));
    return { el: el, collect: function () {
      var used = filled(rows); // ช่องที่ว่างทั้งช่องไม่ส่ง (ข้อใหม่มีช่องว่างเผื่อไว้ 4 ช่อง)
      var out = {
        choices: used.map(function (r) { return { id: r.id, text: r.text.value.trim(), fixed: r.fixed.checked }; }),
        correct: used.filter(function (r) { return r.mark.checked; }).map(function (r) { return r.id; }),
        shuffle: shuffle.input.checked
      };
      if (multi) { out.partial = partial.input.checked; out.wrongPenalty = penalty.input.checked; }
      return out;
    } };
  }

  /** ถูก/ผิด: 2 ตัวเลือก ไม่สลับ */
  function tfEditor(data) {
    var o = data.options || {}, key = data.key || {};
    var ch = o.choices && o.choices.length === 2 ? o.choices : [{ id: 'T', text: 'ถูก' }, { id: 'F', text: 'ผิด' }];
    var group = 'tf' + RLP.util.randomId(6);
    var rows = ch.map(function (c, i) {
      var r = { id: c.id || (i === 0 ? 'T' : 'F') };
      r.mark = h('input', { type: 'radio', name: group, checked: (key.correct || []).indexOf(c.id) >= 0, 'aria-label': 'คำตอบที่ถูก' });
      r.text = textInput(c.text, 60);
      r.el = h('div', { class: 'qt-row' }, h('label', { class: 'qt-mark' }, r.mark), r.text);
      return r;
    });
    var el = h('div', { class: 'qt-editor' },
      h('h3', { text: 'ตัวเลือก' }),
      h('p', { class: 'hint', text: 'แก้ข้อความได้ เช่น Верно / Неверно — กดวงกลมหน้าคำตอบที่ถูก' }),
      rows.map(function (r) { return r.el; }), errSlot('choices'), errSlot('correct'));
    return { el: el, collect: function () {
      return { choices: rows.map(function (r) { return { id: r.id, text: r.text.value.trim() }; }),
        correct: rows.filter(function (r) { return r.mark.checked; }).map(function (r) { return r.id; }), shuffle: false };
    } };
  }

  /** จับคู่: แถว = ซ้าย + ขวาที่ถูก, ตัวลวงฝั่งขวาแยกต่างหาก */
  function matchingEditor(data) {
    var o = data.options || {}, key = data.key || {}, sc = data.scoring || {};
    var pairsKey = key.pairs || {};
    var rightText = {};
    (o.right || []).forEach(function (r) { rightText[r.id] = r.text; });
    var paired = {};
    var pairRows = [], extraRows = [];
    var pairList = h('div', { class: 'qt-list' }), extraList = h('div', { class: 'qt-list' });
    var addPair = smallBtn('+ เพิ่มคู่', function () { addPairRow({}, {}); }, 'btn');
    var addExtra = smallBtn('+ เพิ่มตัวลวงฝั่งขวา', function () { addExtraRow({}); }, 'btn');

    function addPairRow(l, r) {
      var row = { lid: l.id || tmpId(), rid: r.id || tmpId() };
      row.left = textInput(l.text, LIM.OPTION_MAX, 'ฝั่งซ้าย');
      row.right = textInput(r.text, LIM.OPTION_MAX, 'คู่ที่ถูก (ฝั่งขวา)');
      row.el = h('div', { class: 'qt-row qt-pair' }, row.left, h('span', { class: 'qt-eq', text: '↔' }), row.right,
        smallBtn('✕', function () {
          if (pairRows.length <= 2) { UI.toast('ต้องมีอย่างน้อย 2 คู่', 'error'); return; }
          pairRows.splice(pairRows.indexOf(row), 1); pairList.removeChild(row.el); refresh();
        }, 'btn-ghost', 'ลบคู่นี้'));
      pairRows.push(row); pairList.appendChild(row.el); refresh();
    }
    function addExtraRow(r) {
      var row = { rid: r.id || tmpId() };
      row.right = textInput(r.text, LIM.OPTION_MAX, 'ตัวลวง (ไม่มีคู่)');
      row.el = h('div', { class: 'qt-row' }, row.right,
        smallBtn('✕', function () { extraRows.splice(extraRows.indexOf(row), 1); extraList.removeChild(row.el); refresh(); },
          'btn-ghost', 'ลบตัวลวงนี้'));
      extraRows.push(row); extraList.appendChild(row.el); refresh();
    }
    function refresh() {
      addPair.disabled = pairRows.length >= LIM.MAX_PAIRS;
      addExtra.disabled = extraRows.length >= LIM.MAX_RIGHT_EXTRA;
    }

    if (o.left && o.left.length) {
      o.left.forEach(function (l) {
        var rid = pairsKey[l.id];
        paired[rid] = true;
        addPairRow(l, { id: rid, text: rightText[rid] || '' });
      });
      (o.right || []).forEach(function (r) { if (!paired[r.id]) addExtraRow(r); });
    } else {
      addPairRow({}, {}); addPairRow({}, {}); addPairRow({}, {});
    }
    var partial = check('ให้คะแนนรายคู่ (คะแนนบางส่วน)', data.options ? sc.mode === 'PARTIAL' : true);
    var el = h('div', { class: 'qt-editor' },
      h('h3', { text: 'คู่ที่ถูกต้อง' }),
      h('p', { class: 'hint', text: 'พิมพ์คู่ที่ถูกในแถวเดียวกัน ระบบจะสลับฝั่งขวาเองตอนแสดง' }),
      pairList, errSlot('left'), errSlot('pairs'), addPair,
      h('h3', { text: 'ตัวลวงฝั่งขวา (ไม่บังคับ)' }), extraList, errSlot('right'), addExtra,
      h('div', { class: 'checks qt-opts' }, partial.el));
    return { el: el, collect: function () {
      var pr = pairRows.filter(function (r) { return r.left.value.trim() || r.right.value.trim(); });
      var ex = filled(extraRows, 'right');
      return {
        left: pr.map(function (r) { return { id: r.lid, text: r.left.value.trim() }; }),
        right: pr.map(function (r) { return { id: r.rid, text: r.right.value.trim() }; })
          .concat(ex.map(function (r) { return { id: r.rid, text: r.right.value.trim() }; })),
        pairs: pr.map(function (r) { return { left: r.lid, right: r.rid }; }),
        partial: partial.input.checked
      };
    } };
  }

  /** เติมคำ: โจทย์มี [[1]] [[2]] — ช่องคำตอบสร้างตามจำนวนช่องในโจทย์ */
  function fillEditor(data, stemInput) {
    var key = data.key || {}, sc = data.scoring || {};
    var kb = key.blanks || {};
    var sizes = {};
    ((data.options || {}).blanks || []).forEach(function (b) { sizes[b.id] = b.size; });
    var values = {};
    Object.keys(kb).forEach(function (id) { values[id] = (kb[id] || []).join(' | '); });
    var list = h('div', { class: 'qt-list' });
    var inputs = {};
    var info = h('p', { class: 'hint' });

    function count() {
      var n = 0, m, re = /\[\[(\d{1,2})\]\]/g;
      var s = stemInput ? stemInput.value : '';
      while ((m = re.exec(s)) !== null) n++;
      return n;
    }
    function sync() {
      Object.keys(inputs).forEach(function (id) { values[id] = inputs[id].value; });
      var n = Math.min(count(), LIM.MAX_BLANKS);
      UI.clear(list);
      inputs = {};
      for (var i = 1; i <= n; i++) {
        var id = 'b' + i;
        inputs[id] = textInput(values[id] || '', 1100, 'คำตอบที่ยอมรับ คั่นหลายแบบด้วย |  เช่น иду | хожу');
        list.appendChild(h('div', { class: 'qt-row' }, h('span', { class: 'qt-letter', text: '[[' + i + ']]' }), inputs[id]));
      }
      info.textContent = n ? 'โจทย์มี ' + n + ' ช่อง ใส่คำตอบที่ยอมรับของแต่ละช่อง' :
        'ยังไม่มีช่องว่างในโจทย์ — กด "แทรกช่องว่าง" ที่ตำแหน่งเคอร์เซอร์ในโจทย์ หรือพิมพ์ [[1]] เอง';
    }
    var insertBtn = smallBtn('แทรกช่องว่าง [[n]] ในโจทย์', function () {
      if (!stemInput) return;
      var n = count() + 1;
      if (n > LIM.MAX_BLANKS) { UI.toast('ช่องว่างได้ไม่เกิน ' + LIM.MAX_BLANKS + ' ช่อง', 'error'); return; }
      stemInput.focus();
      RLP.cyr.insert(stemInput, '[[' + n + ']]');
    }, 'btn', null);
    insertBtn.addEventListener('mousedown', function (e) { e.preventDefault(); });
    if (stemInput) stemInput.addEventListener('input', sync);
    sync();

    var partial = check('ให้คะแนนรายช่อง (คะแนนบางส่วน)', sc.mode === 'PARTIAL');
    var norm = normalizeBox(data.normalize);
    var el = h('div', { class: 'qt-editor' },
      h('h3', { text: 'ช่องว่างและคำตอบ' }),
      h('p', { class: 'hint', text: 'ช่องต้องเรียง [[1]] [[2]] … ตามลำดับในโจทย์ ไม่ข้ามเลข' }),
      insertBtn, info, list, errSlot('blanks'),
      h('div', { class: 'checks qt-opts' }, partial.el), norm.el);
    return { el: el, collect: function () {
      var blanks = Object.keys(inputs).map(function (id) {
        var b = { id: id, answers: splitAlt(inputs[id].value) };
        if (sizes[id]) b.size = sizes[id];
        return b;
      });
      return { blanks: blanks, partial: partial.input.checked, normalize: norm.collect() };
    } };
  }

  /** ตอบสั้น: รายการคำตอบที่ยอมรับ + ส่งให้ครูตรวจเมื่อไม่ตรง */
  function shortEditor(data) {
    var key = data.key || {}, o = data.options || {};
    var acc = h('textarea', { rows: 4, maxlength: 1100, 'data-cyr': '1', spellcheck: 'false',
      placeholder: '1 บรรทัด = 1 คำตอบที่ยอมรับ' });
    acc.value = (key.accepted || []).join('\n');
    var maxLen = h('input', { type: 'number', min: 1, max: LIM.SHORT_MAX_LENGTH, value: o.maxLength || 50 });
    var review = check('คำตอบที่ไม่ตรงกับรายการ ให้ครูตรวจเอง (แนะนำ)', key.manualReview !== false);
    var norm = normalizeBox(data.normalize);
    var el = h('div', { class: 'qt-editor' },
      h('h3', { text: 'คำตอบที่ยอมรับ' }),
      UI.field('คำตอบ (สูงสุด ' + LIM.MAX_ACCEPTED + ' แบบ)', acc, 'เช่น Москва ↵ в Москве'), errSlot('accepted'),
      UI.field('ความยาวคำตอบสูงสุด (ตัวอักษร)', maxLen),
      h('div', { class: 'checks qt-opts' }, review.el), norm.el);
    return { el: el, collect: function () {
      return { accepted: splitAlt(acc.value), maxLength: Number(maxLen.value) || undefined,
        manualReview: review.input.checked, normalize: norm.collect() };
    } };
  }

  /** เรียงลำดับ: ครูใส่รายการตามลำดับที่ถูก ระบบเก็บแบบสลับ */
  function orderingEditor(data) {
    var o = data.options || {}, key = data.key || {}, sc = data.scoring || {};
    var byId = {};
    (o.items || []).forEach(function (it) { byId[it.id] = it; });
    var initial = (key.order || []).map(function (id) { return byId[id]; }).filter(function (x) { return x; });
    if (!initial.length) initial = [{}, {}, {}];
    var rows = [];
    var list = h('div', { class: 'qt-list' });
    var addBtn = smallBtn('+ เพิ่มรายการ', function () { addRow({}); }, 'btn');

    function addRow(it) {
      var r = { id: it.id || tmpId() };
      r.text = textInput(it.text, LIM.OPTION_MAX, 'รายการ');
      r.num = h('span', { class: 'qt-letter' });
      r.el = h('div', { class: 'qt-row' }, r.num, r.text,
        smallBtn('↑', function () { move(r, -1); }, 'btn-ghost', 'เลื่อนขึ้น'),
        smallBtn('↓', function () { move(r, 1); }, 'btn-ghost', 'เลื่อนลง'),
        smallBtn('✕', function () {
          if (rows.length <= 2) { UI.toast('ต้องมีอย่างน้อย 2 รายการ', 'error'); return; }
          rows.splice(rows.indexOf(r), 1); list.removeChild(r.el); refresh();
        }, 'btn-ghost', 'ลบรายการนี้'));
      rows.push(r); list.appendChild(r.el); refresh();
    }
    function move(r, d) {
      var i = rows.indexOf(r), j = i + d;
      if (j < 0 || j >= rows.length) return;
      rows.splice(i, 1); rows.splice(j, 0, r);
      rows.forEach(function (x) { list.appendChild(x.el); });
      refresh();
    }
    function refresh() {
      rows.forEach(function (r, i) { r.num.textContent = (i + 1) + '.'; });
      addBtn.disabled = rows.length >= LIM.MAX_ORDER_ITEMS;
    }
    initial.forEach(addRow);
    var partial = check('ให้คะแนนตามตำแหน่งที่ถูก (คะแนนบางส่วน)', sc.mode === 'PARTIAL');
    var el = h('div', { class: 'qt-editor' },
      h('h3', { text: 'รายการตามลำดับที่ถูก' }),
      h('p', { class: 'hint', text: 'ใส่ตามลำดับที่ถูกจากบนลงล่าง ระบบจะสลับให้นักเรียนเอง' }),
      list, errSlot('items'), addBtn, h('div', { class: 'checks qt-opts' }, partial.el));
    return { el: el, collect: function () {
      return { items: filled(rows).map(function (r) { return { id: r.id, text: r.text.value.trim() }; }),
        partial: partial.input.checked };
    } };
  }

  /* ============================ มุมมองนักเรียนจากฟอร์ม ============================ */

  /** สร้าง view แบบเดียวกับ qbankStudentView_ ของ Server (ไม่สลับ) เพื่อดูตัวอย่างก่อนบันทึก */
  T.localView = function (type, content, score) {
    var c = content || {};
    var pick = function (list) {
      return (list || []).filter(function (o) { return o.text; }).map(function (o) { return { id: o.id, text: o.text }; });
    };
    var view = { type: type, stem: { text: (c.stem && c.stem.text) || '', note: (c.stem && c.stem.note) || '' },
      score: Number(score) || 0 };
    if (type === 'MC_SINGLE' || type === 'MC_MULTI' || type === 'TRUE_FALSE') {
      view.choices = pick(c.choices); view.multi = type === 'MC_MULTI';
    } else if (type === 'MATCHING') {
      view.left = pick(c.left); view.right = pick(c.right);
    } else if (type === 'FILL_BLANK') {
      view.blanks = (c.blanks || []).map(function (b) { return { id: b.id, size: b.size || 10 }; });
    } else if (type === 'SHORT_ANSWER') {
      view.maxLength = c.maxLength || LIM.SHORT_MAX_LENGTH;
    } else if (type === 'ORDERING') {
      view.items = pick(c.items);
    }
    return view;
  };

  /* ============================ แสดงข้อสอบ (มุมมองนักเรียน) ============================ */

  /** โจทย์หลายบรรทัด: แสดงเป็นข้อความล้วน (ไม่ตีความ HTML) */
  function stemBlock(text) {
    return h('div', { class: 'q-stem', 'lang': 'ru', text: text || '' });
  }

  /**
   * @param {Object} view มุมมองนักเรียน (ไม่มีเฉลย)
   * @param {Object=} opts { name: ใช้แยกกลุ่ม radio เมื่อมีหลายข้อในหน้าเดียว,
   *        value: คำตอบเดิม (รูปแบบเดียวกับ getAnswer — หน้าสอบใช้ตอนกลับเข้าทำต่อ),
   *        onChange(answer): เรียกเมื่อนักเรียนเปลี่ยนคำตอบ (หน้าสอบใช้บันทึกอัตโนมัติ),
   *        letters: 'th' = ป้ายตัวเลือก ก ข ค ง (ค่าเริ่มต้น A B C D) }
   * @return {{el: Element, getAnswer: function(): Object}} getAnswer → รูปแบบ tryAnswer ของ qbank.preview
   */
  T.render = function (view, opts) {
    opts = opts || {};
    var name = opts.name || ('q' + RLP.util.randomId(6));
    var val = opts.value || {};
    var letters = opts.letters === 'th' ? TH_LETTERS : LETTERS;
    var el = h('div', { class: 'q-view' });
    var getAnswer = function () { return {}; };
    var changed = function () { if (typeof opts.onChange === 'function') opts.onChange(getAnswer()); };
    // แจ้งการเปลี่ยนคำตอบจากทุกช่องในข้อนี้ (เลือก/พิมพ์)
    el.addEventListener('change', changed);
    el.addEventListener('input', changed);
    var note = view.stem && view.stem.note ? h('div', { class: 'q-note muted', text: view.stem.note }) : null;

    switch (view.type) {
      case 'MC_SINGLE': case 'MC_MULTI': case 'TRUE_FALSE': {
        var inputs = [];
        el.appendChild(stemBlock(view.stem.text));
        if (note) el.appendChild(note);
        if (view.multi) el.appendChild(h('p', { class: 'hint', text: 'เลือกได้มากกว่า 1 ข้อ' }));
        el.appendChild(h('div', { class: 'q-choices' }, (view.choices || []).map(function (c, i) {
          var inp = h('input', { type: view.multi ? 'checkbox' : 'radio', name: name, value: c.id,
            checked: (val.choiceIds || []).indexOf(c.id) >= 0 });
          inputs.push(inp);
          return h('label', { class: 'q-choice' }, inp,
            view.type === 'TRUE_FALSE' ? null : h('span', { class: 'qt-letter', text: letters[i] + '.' }),
            h('span', { lang: 'ru', text: c.text }));
        })));
        getAnswer = function () {
          return { choiceIds: inputs.filter(function (x) { return x.checked; }).map(function (x) { return x.value; }) };
        };
        break;
      }
      case 'MATCHING': {
        el.appendChild(stemBlock(view.stem.text));
        if (note) el.appendChild(note);
        var sels = [];
        var opts2 = [{ value: '', label: '— เลือกคู่ —' }].concat((view.right || []).map(function (r, i) {
          return { value: r.id, label: (i + 1) + '. ' + r.text };
        }));
        el.appendChild(h('div', { class: 'q-match' }, (view.left || []).map(function (l) {
          var cur = (val.pairs || []).filter(function (x) { return x.left === l.id; })[0];
          var s = UI.select('m_' + l.id, opts2, cur ? cur.right : '');
          s.setAttribute('aria-label', 'คู่ของ ' + l.text);
          sels.push({ left: l.id, sel: s });
          return h('div', { class: 'q-match-row' }, h('span', { lang: 'ru', text: l.text }), s);
        })));
        getAnswer = function () {
          return { pairs: sels.filter(function (x) { return x.sel.value; }).map(function (x) { return { left: x.left, right: x.sel.value }; }) };
        };
        break;
      }
      case 'FILL_BLANK': {
        var blanks = {};
        (view.blanks || []).forEach(function (b) { blanks[b.id] = b; });
        var fields = [];
        var p = h('div', { class: 'q-stem', lang: 'ru' });
        var parts = String(view.stem.text || '').split(/(\[\[\d{1,2}\]\])/);
        parts.forEach(function (part) {
          var m = /^\[\[(\d{1,2})\]\]$/.exec(part);
          if (!m) { if (part) p.appendChild(document.createTextNode(part)); return; }
          var id = 'b' + Number(m[1]);
          var b = blanks[id] || { size: 10 };
          var inp = h('input', { type: 'text', class: 'q-blank', 'data-cyr': '1', maxlength: LIM.ANSWER_MAX,
            autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'ช่องที่ ' + m[1],
            style: null });
          inp.size = Math.max(4, Math.min(40, Number(b.size) || 10));
          var old = (val.blanks || []).filter(function (x) { return x.id === id; })[0];
          if (old) inp.value = old.text || '';
          fields.push({ id: id, input: inp });
          p.appendChild(inp);
        });
        el.appendChild(p);
        if (note) el.appendChild(note);
        getAnswer = function () { return { blanks: fields.map(function (f) { return { id: f.id, text: f.input.value }; }) }; };
        break;
      }
      case 'SHORT_ANSWER': {
        el.appendChild(stemBlock(view.stem.text));
        if (note) el.appendChild(note);
        var ans = h('input', { type: 'text', 'data-cyr': '1', maxlength: view.maxLength || LIM.SHORT_MAX_LENGTH,
          autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'คำตอบ', value: val.text || '' });
        el.appendChild(ans);
        getAnswer = function () { return { text: ans.value }; };
        break;
      }
      case 'ORDERING': {
        el.appendChild(stemBlock(view.stem.text));
        if (note) el.appendChild(note);
        var items = (view.items || []).slice();
        if (val.order && val.order.length === items.length) {
          var byId = {};
          items.forEach(function (it) { byId[it.id] = it; });
          var re = val.order.map(function (id) { return byId[id]; }).filter(Boolean);
          if (re.length === items.length) items = re;
        }
        var box = h('ol', { class: 'q-order' });
        var move = function (i, d) { items.splice(i + d, 0, items.splice(i, 1)[0]); draw(); changed(); };
        var draw = function () {
          UI.clear(box);
          items.forEach(function (it, i) {
            box.appendChild(h('li', { class: 'q-order-item' }, h('span', { lang: 'ru', text: it.text }),
              h('span', { class: 'row-actions' },
                smallBtn('↑', function () { if (i > 0) move(i, -1); }, 'btn-ghost', 'เลื่อนขึ้น'),
                smallBtn('↓', function () { if (i < items.length - 1) move(i, 1); }, 'btn-ghost', 'เลื่อนลง'))));
          });
        };
        draw();
        el.appendChild(box);
        getAnswer = function () { return { order: items.map(function (it) { return it.id; }) }; };
        break;
      }
      default:
        el.appendChild(UI.alert('info', 'ประเภทนี้ยังแสดงตัวอย่างไม่ได้'));
    }
    return { el: el, getAnswer: getAnswer };
  };

  /** ข้อความผลทดลองตรวจ (จาก qbank.preview tryAnswer) */
  T.resultBox = function (r) {
    if (!r) return null;
    var kind = r.fraction >= 1 ? 'ok' : r.fraction > 0 ? 'warn' : 'error';
    var text = 'ได้ ' + r.points + ' / ' + r.max + ' คะแนน';
    if (r.needsReview) text += ' — ต้องให้ครูตรวจยืนยัน (เช่น พิมพ์ตัวละตินหน้าเหมือนรัสเซีย หรือคำตอบไม่ตรงรายการ)';
    return UI.alert(kind, text);
  };
})();
