/**
 * cyrKeyboard.js — แป้นพิมพ์รัสเซีย (Cyrillic) บนหน้าจอ + ปุ่มใส่เครื่องหมายเน้นเสียง
 * ---------------------------------------------------------------
 * ใช้กับช่องที่มี data-cyr="1" (ครูพิมพ์โจทย์/คำตอบ และหน้าสอบของนักเรียนใน Prompt 6 ใช้ซ้ำได้)
 * - กดที่ช่องก่อน แล้วกดแป้น → ตัวอักษรแทรกที่ตำแหน่งเคอร์เซอร์ของช่องนั้น
 * - ปุ่ม ́ (เน้นเสียง) แทรกอักขระ U+0301 ต่อท้ายสระที่อยู่หน้าเคอร์เซอร์ (เช่น а → а́)
 *   ตอนตรวจคำตอบ Server ตัดเครื่องหมายนี้ทิ้งได้ (ตัวเลือก "ไม่สนเครื่องหมายเน้นเสียง")
 * - ไม่ใช่มาตรการความปลอดภัย เป็นเครื่องมือช่วยพิมพ์เท่านั้น
 */
(function () {
  'use strict';
  var h = RLP.ui.h;
  var K = RLP.cyr = {};

  var ROWS = [
    ['ё', 'й', 'ц', 'у', 'к', 'е', 'н', 'г', 'ш', 'щ', 'з', 'х', 'ъ'],
    ['ф', 'ы', 'в', 'а', 'п', 'р', 'о', 'л', 'д', 'ж', 'э'],
    ['я', 'ч', 'с', 'м', 'и', 'т', 'ь', 'б', 'ю']
  ];
  var STRESS = '́';

  var panel = null;      // แผงแป้นพิมพ์ (มีอันเดียวทั้งหน้า)
  var target = null;     // ช่องที่กำลังพิมพ์
  var upper = false;
  var redraw = null;     // วาดแป้นใหม่ (สลับตัวพิมพ์ใหญ่/เล็ก)

  /** จำช่องล่าสุดที่ผู้ใช้กด (เฉพาะช่องที่อนุญาต data-cyr) */
  document.addEventListener('focusin', function (e) {
    var el = e.target;
    if (el && el.getAttribute && el.getAttribute('data-cyr') === '1') target = el;
  });

  /** แทรกข้อความที่เคอร์เซอร์ของช่อง แล้วแจ้ง input event (ให้ฟอร์มรู้ว่าค่าเปลี่ยน) */
  K.insert = function (el, text) {
    if (!el || el.disabled || el.readOnly) return;
    var max = el.maxLength > 0 ? el.maxLength : Infinity;
    var start = el.selectionStart === null || el.selectionStart === undefined ? el.value.length : el.selectionStart;
    var end = el.selectionEnd === null || el.selectionEnd === undefined ? start : el.selectionEnd;
    if (el.value.length - (end - start) + text.length > max) return;
    el.value = el.value.substring(0, start) + text + el.value.substring(end);
    var pos = start + text.length;
    try { el.setSelectionRange(pos, pos); } catch (e) { /* บางช่องไม่รองรับ */ }
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };

  /** ใส่เครื่องหมายเน้นเสียงหลังตัวอักษรก่อนเคอร์เซอร์ (ถ้ามีอยู่แล้วจะเอาออก) */
  K.stress = function (el) {
    if (!el) return;
    var pos = el.selectionStart === null || el.selectionStart === undefined ? el.value.length : el.selectionStart;
    if (pos > 0 && el.value.charAt(pos - 1) === STRESS) {
      el.value = el.value.substring(0, pos - 1) + el.value.substring(pos);
      try { el.setSelectionRange(pos - 1, pos - 1); } catch (e) { /* ข้าม */ }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (pos > 0) K.insert(el, STRESS);
  };

  function key(label, onPress, cls) {
    // mousedown + preventDefault = ไม่ให้ช่องที่พิมพ์เสียโฟกัส (iPad/มือถือคีย์บอร์ดไม่เด้งปิด)
    return h('button', { type: 'button', class: 'cyr-key' + (cls ? ' ' + cls : ''), text: label, tabindex: '-1',
      onmousedown: function (e) { e.preventDefault(); },
      onclick: function (e) { e.preventDefault(); onPress(); } });
  }

  function build() {
    var rows = h('div', { class: 'cyr-rows' });
    var draw = function () {
      RLP.ui.clear(rows);
      ROWS.forEach(function (r) {
        rows.appendChild(h('div', { class: 'cyr-row' }, r.map(function (ch) {
          var c = upper ? ch.toUpperCase() : ch;
          return key(c, function () { press(c); });
        })));
      });
      rows.appendChild(h('div', { class: 'cyr-row' },
        key(upper ? 'абв' : 'АБВ', function () { upper = !upper; draw(); }, 'cyr-wide'),
        key('´ เน้นเสียง', function () { if (ensureTarget()) K.stress(target); }, 'cyr-wide'),
        key('เว้นวรรค', function () { press(' '); }, 'cyr-space'),
        key('⌫', function () { backspace(); }, 'cyr-wide'),
        key('ปิด', function () { K.hide(); }, 'cyr-wide')));
    };
    draw();
    redraw = draw;
    return h('div', { class: 'cyr-panel', role: 'group', 'aria-label': 'แป้นพิมพ์รัสเซีย' },
      h('div', { class: 'small muted', text: 'แตะช่องที่ต้องการพิมพ์ก่อน แล้วกดแป้น' }), rows);
  }

  function ensureTarget() {
    if (target && document.body.contains(target)) return true;
    RLP.ui.toast('แตะช่องที่ต้องการพิมพ์ก่อน', 'error');
    return false;
  }

  function press(ch) {
    if (!ensureTarget()) return;
    K.insert(target, ch);
    // ตัวพิมพ์ใหญ่ใช้ครั้งเดียวแล้วกลับเป็นตัวเล็ก (เหมือนแป้น Shift)
    if (upper && ch !== ' ') { upper = false; if (redraw) redraw(); }
  }

  function backspace() {
    if (!ensureTarget()) return;
    var el = target;
    var s = el.selectionStart, e = el.selectionEnd;
    if (s === null || s === undefined) { s = e = el.value.length; }
    if (s === e && s > 0) s--;
    el.value = el.value.substring(0, s) + el.value.substring(e);
    try { el.setSelectionRange(s, s); } catch (x) { /* ข้าม */ }
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  K.show = function () {
    if (panel && document.body.contains(panel)) return;
    panel = build();
    document.body.appendChild(panel);
    document.body.classList.add('cyr-open');
  };
  K.hide = function () {
    if (panel && panel.parentNode) panel.parentNode.removeChild(panel);
    panel = null;
    document.body.classList.remove('cyr-open');
  };
  K.isOpen = function () { return !!(panel && document.body.contains(panel)); };

  /** ปุ่มเปิด/ปิดแป้นพิมพ์ (วางในหน้าใดก็ได้) */
  K.toggleButton = function () {
    return h('button', { type: 'button', class: 'btn btn-small', text: 'แป้นพิมพ์รัสเซีย (АБВ)',
      onmousedown: function (e) { e.preventDefault(); },
      onclick: function () { if (K.isOpen()) K.hide(); else K.show(); } });
  };

  // เปลี่ยนหน้า = ปิดแป้นพิมพ์
  window.addEventListener('hashchange', function () { K.hide(); target = null; });
})();
