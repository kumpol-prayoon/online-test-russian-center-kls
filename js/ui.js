/**
 * ui.js — สร้างหน้าจอแบบปลอดภัย
 * กฎ: ข้อมูลจาก Server/ผู้ใช้ใส่ด้วย textContent เท่านั้น ห้ามใช้ innerHTML กับข้อมูล (กัน XSS)
 * การซ่อนปุ่มตามสิทธิ์เป็นแค่ความสะดวก — Server ตรวจสิทธิ์ทุกคำขอเสมอ
 */
(function () {
  'use strict';
  var UI = RLP.ui = {};

  /**
   * สร้าง Element: h('button', {class:'btn', onclick: fn, text:'ตกลง'}, child1, child2)
   * attrs พิเศษ: text (textContent), class, on<event>, dataset ใช้ data-xxx ตามปกติ
   */
  UI.h = function (tag, attrs) {
    var el = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'text') el.textContent = String(v);
      else if (k === 'class') el.className = v;
      else if (k.indexOf('on') === 0 && typeof v === 'function') el.addEventListener(k.substring(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'required' || k === 'hidden') el[k] = !!v;
      else el.setAttribute(k, v === true ? '' : String(v));
    });
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  };

  function append(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { append(el, x); }); return; }
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  UI.append = append;

  UI.clear = function (el) { while (el.firstChild) el.removeChild(el.firstChild); return el; };

  /** แทนเนื้อหาหน้าหลัก */
  UI.mount = function () {
    var app = UI.clear(document.getElementById('app'));
    for (var i = 0; i < arguments.length; i++) append(app, arguments[i]);
    app.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    return app;
  };

  UI.pageHeader = function (title, sub, actions) {
    return UI.h('div', { class: 'page-head' },
      UI.h('div', null, UI.h('h1', { text: title }), sub ? UI.h('p', { class: 'muted', text: sub }) : null),
      actions ? UI.h('div', { class: 'actions' }, actions) : null);
  };

  UI.loading = function (text) {
    return UI.h('div', { class: 'loading' }, UI.h('span', { class: 'spinner' }), ' ', text || 'กำลังโหลด…');
  };

  /** กล่องข้อความผิดพลาด (รวมรายการฟิลด์ที่ผิดถ้ามี) */
  UI.errorBox = function (err) {
    var box = UI.h('div', { class: 'alert alert-error', role: 'alert' }, err && err.message ? err.message : 'เกิดข้อผิดพลาด');
    if (err && err.fields && typeof err.fields === 'object' && !Array.isArray(err.fields)) {
      var ul = UI.h('ul');
      Object.keys(err.fields).forEach(function (k) {
        var v = err.fields[k];
        if (typeof v === 'string') ul.appendChild(UI.h('li', { text: v }));
      });
      if (ul.childNodes.length) box.appendChild(ul);
    }
    if (err && err.requestId) box.appendChild(UI.h('div', { class: 'small muted', text: 'รหัสอ้างอิง: ' + err.requestId }));
    return box;
  };

  UI.alert = function (kind, text) {
    return UI.h('div', { class: 'alert alert-' + kind }, text);
  };

  /* ---------------- Toast ---------------- */
  var toastTimer = null;
  UI.toast = function (text, kind) {
    var t = document.getElementById('toast');
    t.textContent = text;
    t.className = 'toast toast-' + (kind || 'ok');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3500);
  };

  /* ---------------- Modal (ไม่ใช้ alert/confirm ของเบราว์เซอร์) ---------------- */

  /**
   * เปิดหน้าต่าง: คืน { close, body, footer }
   */
  UI.modal = function (title, content, buttons) {
    var root = document.getElementById('modalRoot');
    var close = function () { if (wrap.parentNode) root.removeChild(wrap); document.removeEventListener('keydown', onKey); };
    var onKey = function (e) { if (e.key === 'Escape') close(); };
    var footer = UI.h('div', { class: 'modal-foot' });
    var body = UI.h('div', { class: 'modal-body' }, content);
    var box = UI.h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      UI.h('div', { class: 'modal-head' }, UI.h('h2', { text: title }),
        UI.h('button', { class: 'btn btn-ghost btn-small', type: 'button', 'aria-label': 'ปิด', onclick: close, text: '✕' })),
      body, footer);
    var wrap = UI.h('div', { class: 'modal-wrap' }, box);
    (buttons || []).filter(function (b) { return !!b; }).forEach(function (b) {
      footer.appendChild(UI.h('button', { class: 'btn ' + (b.kind || ''), type: 'button', text: b.text,
        onclick: function () { b.onClick ? b.onClick(close) : close(); } }));
    });
    root.appendChild(wrap);
    document.addEventListener('keydown', onKey);
    var first = box.querySelector('input,select,textarea,button.btn-primary');
    if (first) setTimeout(function () { first.focus(); }, 30);
    return { close: close, body: body, footer: footer };
  };

  /** ยืนยัน → Promise<boolean> */
  UI.confirm = function (title, message, okText, danger) {
    return new Promise(function (resolve) {
      UI.modal(title, UI.h('p', { text: message }), [
        { text: 'ยกเลิก', kind: 'btn-ghost', onClick: function (c) { c(); resolve(false); } },
        { text: okText || 'ตกลง', kind: danger ? 'btn-danger' : 'btn-primary', onClick: function (c) { c(); resolve(true); } }
      ]);
    });
  };

  /** ถามเหตุผล (บันทึกลง AuditLog) → Promise<string|null> */
  UI.askReason = function (title, message, okText) {
    return new Promise(function (resolve) {
      var ta = UI.h('textarea', { rows: 3, maxlength: 300, placeholder: 'เหตุผล (อย่างน้อย 3 ตัวอักษร)' });
      var err = UI.h('div', { class: 'field-error' });
      UI.modal(title, [message ? UI.h('p', { text: message }) : null, ta, err], [
        { text: 'ยกเลิก', kind: 'btn-ghost', onClick: function (c) { c(); resolve(null); } },
        { text: okText || 'ยืนยัน', kind: 'btn-primary', onClick: function (c) {
          var v = ta.value.trim();
          if (v.length < 3) { err.textContent = 'กรุณาระบุเหตุผลอย่างน้อย 3 ตัวอักษร'; return; }
          c(); resolve(v);
        } }
      ]);
    });
  };

  /* ---------------- ฟอร์ม ---------------- */

  /** ช่องกรอกพร้อมป้ายชื่อ */
  UI.field = function (label, input, hint) {
    var id = input.id || ('f' + RLP.util.randomId(8));
    input.id = id;
    return UI.h('div', { class: 'field' },
      UI.h('label', { for: id, text: label }), input.type === 'password' ? UI.passwordToggle(input) : input,
      hint ? UI.h('div', { class: 'hint', text: hint }) : null,
      UI.h('div', { class: 'field-error', 'data-for': input.name || '' }));
  };

  /** ช่องรหัสผ่าน + ปุ่มรูปตา กดเพื่อแสดง/ซ่อนรหัสที่พิมพ์ (เฉพาะบนจอเครื่องนี้ ไม่ได้ส่งหรือเก็บที่ไหน) */
  UI.passwordToggle = function (input) {
    var btn = UI.h('button', { class: 'pw-eye', type: 'button', 'aria-controls': input.id,
      'aria-label': 'แสดงรหัสผ่าน', 'aria-pressed': 'false', title: 'แสดงรหัสผ่าน' });
    var set = function (show) {
      input.type = show ? 'text' : 'password';
      btn.setAttribute('aria-pressed', show ? 'true' : 'false');
      btn.setAttribute('aria-label', show ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน');
      btn.title = btn.getAttribute('aria-label');
    };
    btn.addEventListener('click', function () { set(input.type === 'password'); input.focus(); });
    input.setAttribute('autocapitalize', 'none');
    input.setAttribute('spellcheck', 'false');
    input.setAttribute('autocorrect', 'off');
    input._pwHide = function () { set(false); };
    return UI.h('div', { class: 'pw-wrap' }, input, btn);
  };
  // ส่งฟอร์มเมื่อไร ซ่อนรหัสผ่านกลับทุกช่อง (กันค้างให้คนข้าง ๆ เห็น)
  document.addEventListener('submit', function (e) {
    var list = e.target.querySelectorAll ? e.target.querySelectorAll('.pw-wrap input') : [];
    for (var i = 0; i < list.length; i++) if (list[i]._pwHide) list[i]._pwHide();
  }, true);

  UI.select = function (name, options, value) {
    var s = UI.h('select', { name: name });
    options.forEach(function (o) {
      s.appendChild(UI.h('option', { value: o.value, text: o.label, selected: String(o.value) === String(value) }));
    });
    return s;
  };

  /** แสดง error รายฟิลด์ใต้ช่อง (ชื่อฟิลด์ตรงกับ name ของ input) */
  UI.showFieldErrors = function (form, err) {
    form.querySelectorAll('.field-error').forEach(function (e) { e.textContent = ''; });
    if (!err || !err.fields) return;
    Object.keys(err.fields).forEach(function (k) {
      var key = k.split('.')[0].split('[')[0];
      var slot = form.querySelector('.field-error[data-for="' + key.replace(/"/g, '') + '"]');
      if (slot && typeof err.fields[k] === 'string') slot.textContent = err.fields[k];
    });
  };

  /** ปิดปุ่มระหว่างรอ แล้วคืนสภาพ */
  UI.busy = function (btn, promise, busyText) {
    var old = btn.textContent;
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    UI.clear(btn);
    btn.appendChild(UI.h('span', { class: 'spinner spinner-sm' }));
    btn.appendChild(document.createTextNode(busyText || 'กำลังดำเนินการ…'));
    return promise.finally(function () { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.textContent = old; });
  };

  /** ตาราง: cols = [{label, get(row) → string|Node, class}] */
  UI.table = function (cols, rows, emptyText) {
    if (!rows.length) return UI.h('p', { class: 'muted', text: emptyText || 'ไม่มีข้อมูล' });
    var thead = UI.h('thead', null, UI.h('tr', null, cols.map(function (c) { return UI.h('th', { class: c.class, text: c.label }); })));
    var tbody = UI.h('tbody', null, rows.map(function (r) {
      return UI.h('tr', null, cols.map(function (c) {
        var v = c.get(r);
        return UI.h('td', { class: c.class, 'data-label': c.label }, v === null || v === undefined ? '' : v);
      }));
    }));
    return UI.h('div', { class: 'table-wrap' }, UI.h('table', { class: 'table' }, thead, tbody));
  };

  UI.badge = function (text, kind) { return UI.h('span', { class: 'badge badge-' + (kind || 'gray'), text: text }); };

  /** แท็บแบบง่าย */
  UI.tabs = function (items, active, onSelect) {
    return UI.h('div', { class: 'tabs', role: 'tablist' }, items.map(function (it) {
      return UI.h('button', { type: 'button', role: 'tab', class: 'tab' + (it.key === active ? ' active' : ''),
        'aria-selected': it.key === active ? 'true' : 'false', text: it.label, onclick: function () { onSelect(it.key); } });
    }));
  };

  /** แสดงรหัสผ่านเริ่มต้นครั้งเดียว (บัญชีครู/รีเซ็ตรายคน) */
  UI.showOneTimePassword = function (title, loginId, name, password) {
    UI.modal(title, [
      UI.alert('warn', 'รหัสผ่านนี้แสดงครั้งเดียว ระบบไม่เก็บรหัสจริงไว้ กรุณาจดหรือแจ้งเจ้าของบัญชีตอนนี้'),
      UI.h('dl', { class: 'kv' },
        UI.h('dt', { text: 'ชื่อ' }), UI.h('dd', { text: name || '-' }),
        UI.h('dt', { text: 'รหัสผู้ใช้' }), UI.h('dd', { class: 'mono big', text: loginId }),
        UI.h('dt', { text: 'รหัสผ่านเริ่มต้น' }), UI.h('dd', { class: 'mono big', text: password })),
      UI.h('p', { class: 'muted', text: 'เมื่อเข้าสู่ระบบครั้งแรก ระบบจะให้ตั้งรหัสผ่านใหม่' })
    ], [{ text: 'จดแล้ว ปิดหน้าต่าง', kind: 'btn-primary' }]);
  };
})();
