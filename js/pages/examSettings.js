/**
 * examSettings.js — แท็บ "ตั้งค่า" และ "ตรวจก่อนเผยแพร่" ของหน้าสร้างข้อสอบ
 * RLP.examSettings.form(settings, opts)   → Element   (แก้ค่าใน settings โดยตรง แล้วเรียก opts.onChange)
 * RLP.examSettings.checkView(check, { onFix }) → Element  (onFix(fix) = ปุ่มแก้จากผลตรวจ)
 *
 * ค่าตั้งเหล่านี้เป็น "ค่าตั้งต้นของรอบสอบ" — เวลาเปิด/ปิดจริงกำหนดตอนมอบหมายรอบสอบ (Prompt 5)
 * ทุกค่าตรวจซ้ำที่ Server; การตั้งค่าบนหน้าเว็บไม่ใช่มาตรการความปลอดภัย
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h;

  var DISPLAY = [['ONE', 'ทีละข้อ'], ['SECTION', 'ทีละตอน'], ['ALL', 'ทุกข้อในหน้าเดียว']];
  var DEVICES = [['COMPUTER', 'คอมพิวเตอร์'], ['TABLET', 'แท็บเล็ต/iPad'], ['PHONE', 'โทรศัพท์']];
  var ON_EXCEED = [['WARN', 'เตือนและบันทึกให้ครูดู'], ['LOCK', 'ล็อกหน้าสอบ รอครูปลด']];
  var SHOW_SCORE = [['IMMEDIATE', 'ทันทีที่ส่ง'], ['AFTER_CLOSE', 'หลังปิดรอบสอบ'], ['ON_RELEASE', 'เมื่อครูประกาศ']];
  var SHOW_KEY = [['NEVER', 'ไม่แสดง'], ['AFTER_ALL_CLOSED', 'หลังปิดทุกรอบของข้อสอบนี้']];
  var SCORING = [['PER_ITEM', 'คะแนนรายข้อ (ตามที่ตั้งแต่ละข้อ)'], ['STANDARD', 'ทุกข้อคะแนนเท่ากัน']];
  var PARTIAL = [['QUESTION', 'ตามที่ตั้งในแต่ละข้อ'], ['ALL', 'ให้คะแนนบางส่วนทุกข้อ'], ['PARTIAL', 'ไม่ให้คะแนนบางส่วน (ถูกครบจึงได้)']];
  var POLICY = [['HIGHEST', 'ครั้งที่ได้คะแนนสูงสุด'], ['LATEST', 'ครั้งล่าสุด'], ['AVERAGE', 'ค่าเฉลี่ย'], ['FIRST', 'ครั้งแรก']];
  var SETS = ['A', 'B', 'C', 'D', 'E', 'F'];

  function opts(list) { return list.map(function (x) { return { value: x[0], label: x[1] }; }); }

  /** ช่องติ๊ก */
  function check(obj, key, text, ro, onChange, hint) {
    var cb = h('input', { type: 'checkbox', checked: !!obj[key], disabled: ro });
    cb.addEventListener('change', function () { obj[key] = cb.checked; onChange(); });
    return h('div', { class: 'field' }, h('label', { class: 'check' }, cb, text), hint ? h('div', { class: 'hint', text: hint }) : null);
  }
  /** ตัวเลือก */
  function pick(obj, key, label, list, ro, onChange, hint) {
    var s = UI.select(key, opts(list), obj[key]);
    s.disabled = !!ro;
    s.addEventListener('change', function () { obj[key] = s.value; onChange(); });
    return UI.field(label, s, hint);
  }
  /** ตัวเลข (ว่าง = null) */
  function num(obj, key, label, min, max, ro, onChange, hint, step) {
    var i = h('input', { type: 'number', inputmode: step ? 'decimal' : 'numeric', min: min, max: max, step: step || 1,
      value: obj[key] === null || obj[key] === undefined ? '' : obj[key], disabled: ro });
    i.addEventListener('input', function () {
      var v = i.value.trim();
      obj[key] = v === '' ? null : Number(v);
      onChange();
    });
    return UI.field(label, i, hint);
  }
  /** วันเวลา (datetime-local เวลาไทย) */
  function when(obj, key, label, ro, onChange) {
    var v = obj[key] ? String(obj[key]).substring(0, 16) : '';
    var i = h('input', { type: 'datetime-local', value: v, disabled: ro });
    i.addEventListener('change', function () { obj[key] = i.value || ''; onChange(); });
    return UI.field(label, i);
  }
  function group(title, sub) {
    var rest = Array.prototype.slice.call(arguments, 2);
    return h('div', { class: 'card' }, h('h2', { text: title }), sub ? h('p', { class: 'hint', text: sub }) : null, h('div', { class: 'grid-2' }, rest));
  }

  /**
   * ฟอร์มค่าตั้ง (แก้ settings ในที่เดิม)
   * @param {Object} s settings
   * @param {{readOnly:boolean, meta:Object, onChange:function, onReset:function}} o
   */
  function form(s, o) {
    var ro = !!o.readOnly;
    var ch = o.onChange || function () {};
    var rz = s.randomize = s.randomize || {};
    var df = s.defaults = s.defaults || {};
    var rt = s.retake = s.retake || {};
    var sc = s.security = s.security || {};
    var rs = s.results = s.results || {};
    var sg = s.scoring = s.scoring || {};
    var wrap = h('div');
    var redraw = function () { UI.clear(wrap); build(); };
    var chRedraw = function () { ch(); redraw(); };

    function build() {
      var sets = h('div', { class: 'filters' }, SETS.map(function (L) {
        var cb = h('input', { type: 'checkbox', checked: (rz.sets || []).indexOf(L) >= 0, disabled: ro });
        cb.addEventListener('change', function () {
          var cur = (rz.sets || []).filter(function (x) { return x !== L; });
          if (cb.checked) cur.push(L);
          rz.sets = cur.sort();
          ch();
        });
        return h('label', { class: 'check' }, cb, 'ชุด ' + L);
      }));
      var devs = h('div', { class: 'checks' }, DEVICES.map(function (d) {
        var cb = h('input', { type: 'checkbox', checked: (sc.devices || []).indexOf(d[0]) >= 0, disabled: ro });
        cb.addEventListener('change', function () {
          var cur = (sc.devices || []).filter(function (x) { return x !== d[0]; });
          if (cb.checked) cur.push(d[0]);
          if (!cur.length) { cb.checked = true; UI.toast('ต้องเลือกอย่างน้อย 1 อุปกรณ์', 'error'); return; }
          sc.devices = cur;
          ch();
        });
        return h('label', { class: 'check' }, cb, d[1]);
      }));

      UI.append(wrap, [
        ro ? null : h('div', { class: 'actions' }, h('button', { class: 'btn btn-ghost btn-small', type: 'button',
          text: 'คืนค่าตั้งต้นตามประเภทการสอบ', onclick: function () { o.onReset && o.onReset(); } })),
        group('การสุ่ม', 'สุ่มจาก Seed ของแต่ละคน: กลับเข้าสอบใหม่ได้ลำดับเดิม ข้อในบทอ่าน/บทฟังเดียวกันอยู่ติดกันเสมอ',
          check(rz, 'shuffleItems', 'สลับลำดับข้อ', ro, chRedraw),
          rz.shuffleItems ? check(rz, 'keepSections', 'สลับเฉพาะภายในตอน (ตอนเรียงตามเดิม)', ro, ch) : null,
          check(rz, 'shuffleChoices', 'สลับตัวเลือก (ตัวเลือกที่ตรึงไว้ เช่น "ถูกทุกข้อ" อยู่ที่เดิม)', ro, ch),
          o.advanced ? h('div', { class: 'field' }, h('label', { text: 'ชุดคู่ขนาน (ไม่บังคับ)' }), sets,
            h('div', { class: 'hint', text: 'ใช้เมื่อต้องการพิมพ์หรือแจกเป็นชุด A/B/C — ทุกชุดคะแนนเต็มเท่ากัน' })) : null),
        group('การสอบ (ค่าตั้งต้นของรอบสอบ)', 'เวลาเปิด–ปิดจริงตั้งตอนมอบหมายให้กลุ่มเรียน ค่านี้เป็นค่าเริ่มต้นเท่านั้น',
          when(df, 'openAt', 'เวลาเปิด', ro, ch), when(df, 'closeAt', 'เวลาปิด', ro, ch),
          num(df, 'maxAttempts', 'จำนวนครั้งที่สอบได้', 1, 10, ro, ch),
          num(df, 'lateLimitMin', 'เข้าสอบสายได้ไม่เกิน (นาที)', 0, 120, ro, ch),
          pick(o.meta, 'attemptPolicy', 'ใช้คะแนนครั้งไหน (สอบหลายครั้ง)', POLICY, ro, ch),
          check(rt, 'allowed', 'เปิดให้สอบใหม่', ro, chRedraw),
          rt.allowed ? num(rt, 'belowPercent', 'เฉพาะคนที่ได้ต่ำกว่า (%)', 0, 100, ro, ch, 'เว้นว่าง = ทุกคน') : null,
          rt.allowed ? num(rt, 'minGapMin', 'เว้นระยะก่อนสอบใหม่ (นาที)', 0, 10080, ro, ch) : null),
        group('การแสดงผลและความปลอดภัย', 'ระบบเก็บหลักฐานให้ครูตัดสิน ไม่ตัดสิทธิ์หรือส่งข้อสอบแทนนักเรียนอัตโนมัติ และป้องกันการทุจริตไม่ได้ 100%',
          pick(sc, 'display', 'การแสดงข้อสอบ', DISPLAY, ro, chRedraw),
          check(sc, 'allowBack', 'ย้อนกลับไปแก้ข้อก่อนหน้าได้', ro, chRedraw),
          // Prompt 11 Phase 2 (F2): ระบบยังไม่บังคับเวลาต่อข้อ → ซ่อนไว้ แสดงเฉพาะข้อสอบที่เคยตั้งค่าไว้ เพื่อให้ตั้งกลับเป็น 0 ได้
          sc.perItemSec ? num(sc, 'perItemSec', 'จำกัดเวลาต่อข้อ (วินาที) — ยังไม่เปิดใช้', 0, 600, ro, ch,
            'ระบบยังไม่บังคับเวลาต่อข้อ ค่านี้ไม่มีผลกับการสอบ แนะนำให้ตั้งเป็น 0') : null,
          check(sc, 'accessCode', 'ต้องใช้รหัสเข้าสอบ (ครูแจ้งในห้อง)', ro, ch),
          h('div', { class: 'field' }, h('label', { text: 'อุปกรณ์ที่อนุญาต' }), devs,
            h('div', { class: 'hint', text: 'ตรวจจากข้อมูลเบราว์เซอร์ ปลอมได้ ใช้เป็นข้อมูลประกอบเท่านั้น' })),
          check(sc, 'fullscreen', 'ขอให้เปิดเต็มจอ (คอมพิวเตอร์/Android)', ro, ch, 'iPad/iPhone (Safari) ไม่รองรับโหมดเต็มจอของหน้าเว็บ ระบบจะข้ามขั้นนี้'),
          num(sc, 'maxLeaves', 'ออกจากหน้าสอบได้ไม่เกิน (ครั้ง)', 0, 20, ro, ch),
          pick(sc, 'onExceed', 'เมื่อออกเกินกำหนด', ON_EXCEED, ro, ch),
          num(sc, 'audioMaxPlays', 'เปิดฟังเสียงได้ (ครั้งต่อข้อ)', 1, 5, ro, ch),
          check(sc, 'allowPaste', 'อนุญาตให้วางข้อความ (Paste) ในช่องคำตอบ', ro, ch)),
        group('การให้คะแนนและผลสอบ', null,
          pick(sg, 'mode', 'รูปแบบคะแนน', SCORING, ro, chRedraw),
          sg.mode === 'STANDARD' ? num(sg, 'standardScore', 'คะแนนต่อข้อ', 0.25, 100, ro, ch, 'ใช้เป็นคะแนนตั้งต้นเมื่อเพิ่มข้อใหม่', 0.25) : null,
          pick(sg, 'partial', 'คะแนนบางส่วน (ข้อหลายคำตอบ/จับคู่/เติมคำ)', PARTIAL, ro, ch),
          pick(rs, 'showScore', 'นักเรียนเห็นคะแนน', SHOW_SCORE, ro, ch),
          pick(rs, 'showKey', 'นักเรียนเห็นเฉลย', SHOW_KEY, ro, ch))
      ]);
    }
    build();
    return wrap;
  }

  /* ============================ Blueprint และผลตรวจ ============================ */

  var SKILL_LABEL = { NONE: 'ไม่ระบุ', MIXED: 'คละ' };
  function skillName(k) { return SKILL_LABEL[k] || RLP.qtypes.label(RLP.qtypes.SKILLS, k); }

  var FIX_LABEL = { SET_FULL: function (f) { return 'ตั้งคะแนนเต็มเป็น ' + f.value; }, REMOVE_SLOT: function (f) { return 'ลบกฎสุ่มช่อง ' + f.slot; } };

  function checkView(c, opts) {
    opts = opts || {};
    if (!c) return UI.alert('info', 'ยังไม่มีผลตรวจ');
    var out = [];
    out.push(h('div', { class: 'card' },
      h('h2', { text: 'ผลตรวจก่อนเผยแพร่' }),
      h('p', null, 'คะแนนรวม ', h('strong', { text: String(c.fullScore) }), ' · นักเรียน 1 คนได้ ', h('strong', { text: String(c.itemCount) }), ' ข้อ'),
      c.errors.length ? UI.h('div', { class: 'alert alert-error', role: 'alert' }, h('strong', { text: 'ต้องแก้ก่อนเผยแพร่ (' + c.errors.length + ')' }),
        h('ul', null, c.errors.map(function (e) {
          var fx = e.fix && opts.onFix && FIX_LABEL[e.fix.action] ? h('button', { class: 'btn btn-small btn-primary ex-fix', type: 'button',
            text: FIX_LABEL[e.fix.action](e.fix), onclick: function () { opts.onFix(e.fix); } }) : null;
          return h('li', null, e.message, fx ? [' ', fx] : null);
        }))) :
        UI.alert('ok', 'ผ่านการตรวจ เผยแพร่ได้'),
      c.warnings.length ? h('div', { class: 'alert alert-warn' }, h('strong', { text: 'ข้อควรระวัง (' + c.warnings.length + ')' }),
        h('ul', null, c.warnings.map(function (e) { return h('li', { text: e.message }); }))) : null));

    var bp = c.blueprint;
    if (bp && bp.rows.length) {
      var cols = [{ label: 'ตัวชี้วัด', get: function (r) {
        return h('div', null, h('strong', { class: 'mono', text: r.code }), r.description ? h('div', { class: 'small muted', text: r.description }) : null);
      } }];
      bp.skills.forEach(function (k) {
        cols.push({ label: skillName(k), get: function (r) { var x = r.cells[k]; return x ? x.n + ' ข้อ / ' + x.score : '-'; } });
      });
      cols.push({ label: 'รวม', get: function (r) { return h('strong', { text: r.n + ' ข้อ / ' + r.score }); } });
      cols.push({ label: '%', get: function (r) { return r.percent + '%'; } });
      var diffKeys = Object.keys(bp.difficulty).sort();
      out.push(h('div', { class: 'card' }, h('h2', { text: 'Blueprint: ตัวชี้วัด × ทักษะ (จำนวนข้อ / คะแนน)' }),
        UI.table(cols, bp.rows),
        h('p', { class: 'small muted', text: 'รวม ' + bp.total.n + ' ข้อ ' + bp.total.score + ' คะแนน · ข้อที่ผูกหลายตัวชี้วัดนับในตัวแรก · กฎสุ่มที่มีหลายตัวชี้วัด = "คละ"' }),
        h('h3', { text: 'ระดับความยาก' }),
        h('div', { class: 'filters' }, diffKeys.map(function (k) {
          var d = bp.difficulty[k];
          return UI.badge((k === 'NONE' ? 'ไม่ระบุ' : k === 'MIXED' ? 'คละ' : 'ยาก ' + k) + ': ' + d.n + ' ข้อ', 'gray');
        }))));
    }
    return h('div', null, out);
  }

  RLP.examSettings = { form: form, checkView: checkView, POLICY: POLICY };
})();
