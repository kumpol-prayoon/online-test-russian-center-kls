/**
 * adminSystem.js — ตั้งค่าระบบ + สถานะระบบ (#admin-system) และประวัติการแก้ไข (#audit)
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h, U = RLP.util, S = RLP.session;

  function renderSystem() {
    var statusBox = h('div', { class: 'card' }, UI.loading());
    var settingsBox = h('div', { class: 'card' }, UI.loading());
    UI.mount(UI.pageHeader('ตั้งค่าระบบ'), statusBox, settingsBox);

    RLP.api.call('admin.status', {}).then(function (d) {
      UI.clear(statusBox);
      var missing = d.sheets.filter(function (s) { return !s.exists; }).map(function (s) { return s.name; });
      UI.append(statusBox, [
        h('h2', { text: 'สถานะระบบ' }),
        d.activeAssignments > 0 ? UI.alert('warn', 'มีรอบสอบกำลัง Active ' + d.activeAssignments + ' รอบ — ห้ามอัปเดตระบบ (Deploy) ตอนนี้') : null,
        h('dl', { class: 'kv' },
          h('dt', { text: 'สภาพแวดล้อม' }), h('dd', { text: d.env }),
          h('dt', { text: 'เวอร์ชัน Server / หน้าเว็บ' }), h('dd', { text: d.serverVersion + ' / ' + RLP.session.clientVersion() }),
          h('dt', { text: 'ภาคเรียนปัจจุบัน' }), h('dd', { text: d.currentTerm ? d.currentTerm.termId : '-' }),
          h('dt', { text: 'ค่าลับพร้อม' }), h('dd', { text: d.secretsReady ? 'พร้อม' : 'ยังไม่พร้อม (รัน setupSecrets)' }),
          h('dt', { text: 'รหัส Admin เริ่มต้นค้าง' }), h('dd', { text: d.initialAdminPasswordLeft ? 'มี — ลบออกจาก Script Properties' : 'ไม่มี' }),
          h('dt', { text: 'ตารางข้อมูล' }), h('dd', { text: missing.length ? 'ขาด: ' + missing.join(', ') : 'ครบ ' + d.sheets.length + ' ตาราง' })),
        h('h3', { text: 'ข้อผิดพลาดล่าสุด' }),
        UI.table([
          { label: 'เวลา', get: function (e) { return U.thaiDateTime(e.at); } },
          { label: 'คำสั่ง', get: function (e) { return e.action; } },
          { label: 'รหัส', get: function (e) { return e.code; } },
          { label: 'ข้อความ', get: function (e) { return e.message; } },
          { label: 'อ้างอิง', class: 'mono small', get: function (e) { return e.requestId; } }
        ], d.recentErrors, 'ไม่มีข้อผิดพลาด')
      ]);
    }).catch(function (err) { UI.clear(statusBox).appendChild(UI.errorBox(err)); });

    RLP.api.call('admin.settings.get', {}).then(function (d) {
      UI.clear(settingsBox);
      var inputs = {};
      var fieldOf = function (it) {
        var input;
        if (it.type === 'BOOL') {
          input = UI.select(it.key, [{ value: 'TRUE', label: 'ใช่' }, { value: 'FALSE', label: 'ไม่ใช่' }], String(it.value).toUpperCase());
        } else {
          input = h('input', { name: it.key, value: it.value, type: it.type === 'INT' ? 'number' : 'text', min: it.min, max: it.max });
        }
        inputs[it.key] = { input: input, old: String(it.value) };
        return UI.field(it.description, input, it.type === 'INT' ? 'ช่วง ' + it.min + '–' + it.max : null);
      };
      // Prompt 7: เกณฑ์ตรวจความผิดปกติ (group 'integrity') ซ่อนไว้ใต้ "ตัวเลือกขั้นสูง" — ค่าเริ่มต้นใช้ได้เลย
      var basic = d.items.filter(function (it) { return it.group !== 'integrity'; });
      var ig = d.items.filter(function (it) { return it.group === 'integrity'; });
      var form = h('form', { novalidate: true }, basic.map(fieldOf),
        ig.length ? h('details', { class: 'advanced' },
          h('summary', { text: 'ตัวเลือกขั้นสูง: เกณฑ์ตรวจความผิดปกติ (' + ig.length + ' ค่า)' }),
          h('p', { class: 'hint', text: 'ใช้กับธงในหน้าคุมสอบและรายงานหลังสอบ ค่าเริ่มต้นเหมาะกับห้อง 30–45 คน ถ้าปรับให้ไวขึ้นจะขึ้นธงผิดบ่อยขึ้น' }),
          ig.map(fieldOf)) : null);
      var msg = h('div');
      var btn = h('button', { class: 'btn btn-primary', type: 'button', text: 'บันทึกค่าตั้งค่า', disabled: !S.can('settings.manage', 'write') });
      btn.addEventListener('click', function () {
        var items = Object.keys(inputs).filter(function (k) { return String(inputs[k].input.value) !== inputs[k].old; })
          .map(function (k) { return { key: k, value: String(inputs[k].input.value) }; });
        UI.clear(msg);
        if (!items.length) { UI.toast('ไม่มีค่าที่เปลี่ยน'); return; }
        UI.busy(btn, RLP.api.call('admin.settings.save', { items: items }).then(function () {
          UI.toast('บันทึกแล้ว'); RLP.router.render();
        }).catch(function (err) { msg.appendChild(UI.errorBox(err)); UI.showFieldErrors(form, err); }));
      });
      UI.append(settingsBox, [h('h2', { text: 'ค่าตั้งค่า' }), msg, form, h('div', { class: 'actions' }, btn)]);
    }).catch(function (err) { UI.clear(settingsBox).appendChild(UI.errorBox(err)); });
  }

  /* ---------------- AuditLog ---------------- */
  var af = { page: 1, action: '', from: '', to: '' };

  function renderAudit() {
    var action = h('input', { placeholder: 'คำสั่ง เช่น auth.login', value: af.action, maxlength: 60 });
    var from = h('input', { type: 'date', value: af.from, 'aria-label': 'ตั้งแต่วันที่' });
    var to = h('input', { type: 'date', value: af.to, 'aria-label': 'ถึงวันที่' });
    var body = h('div');
    var go = function () { af = { page: 1, action: action.value.trim(), from: from.value, to: to.value }; load(); };
    UI.mount(UI.pageHeader('ประวัติการแก้ไข (AuditLog)', 'บันทึกทุกการเปลี่ยนแปลงข้อมูล แก้ไขหรือลบไม่ได้'),
      h('div', { class: 'card filters' }, action, from, to, h('button', { class: 'btn', type: 'button', text: 'ค้นหา', onclick: go })), body);
    function load() {
      UI.clear(body).appendChild(UI.loading());
      var p = { page: af.page };
      if (af.action) p.action = af.action;
      if (af.from) p.from = af.from;
      if (af.to) p.to = af.to;
      RLP.api.call('audit.list', p).then(function (d) {
        UI.clear(body);
        body.appendChild(UI.table([
          { label: 'เวลา', get: function (a) { return U.thaiDateTime(a.at); } },
          { label: 'ผู้ทำ', get: function (a) { return a.actorName || a.actorUserId || '-'; } },
          { label: 'คำสั่ง', class: 'mono', get: function (a) { return a.action; } },
          { label: 'รายการ', class: 'small', get: function (a) { return (a.entityType || '') + ' ' + (a.entityId || ''); } },
          { label: 'ผล', get: function (a) { return a.result === 'OK' ? UI.badge('OK', 'ok') : UI.badge(a.result, 'error'); } },
          { label: 'เหตุผล', get: function (a) { return a.reason || ''; } },
          { label: 'รายละเอียด', get: function (a) {
            if (!a.before && !a.after) return '';
            return h('details', null, h('summary', { text: 'ดู' }),
              h('pre', { class: 'small', text: 'ก่อน: ' + JSON.stringify(a.before, null, 1) + '\nหลัง: ' + JSON.stringify(a.after, null, 1) }));
          } }
        ], d.items, 'ไม่พบรายการ'));
        var pages = Math.max(1, Math.ceil(d.total / d.pageSize));
        body.appendChild(h('div', { class: 'pager' },
          h('button', { class: 'btn btn-small', type: 'button', text: '‹ ใหม่กว่า', disabled: d.page <= 1, onclick: function () { af.page--; load(); } }),
          ' หน้า ' + d.page + '/' + pages + ' (' + d.total + ' รายการ) ',
          h('button', { class: 'btn btn-small', type: 'button', text: 'เก่ากว่า ›', disabled: d.page >= pages, onclick: function () { af.page++; load(); } })));
      }).catch(function (err) { UI.clear(body).appendChild(UI.errorBox(err)); });
    }
    load();
  }

  RLP.router.add('admin-system', { render: renderSystem, staffOnly: true, perm: 'settings.manage' });
  RLP.router.add('audit', { render: renderAudit, staffOnly: true, perm: 'audit.view' });
})();
