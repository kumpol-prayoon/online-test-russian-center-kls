/**
 * takeExam.js — หน้าทำข้อสอบของนักเรียน (Prompt 6)   #take/<assignmentId>
 * ---------------------------------------------------------------
 * ขั้นตอน: บัตรเข้าสอบ (exam.checkEntry) → หน้ากติกา (กดยอมรับ) → exam.start → ทำข้อสอบ → exam.submit → หน้าส่งแล้ว
 *
 * หลักการ (ตามแผนที่อนุมัติ D1–D5):
 * - Server ตัดสินทุกอย่าง: เวลา, ข้อที่เปิดได้, สถานะ, การรับคำตอบ — ตัวนับเวลาในหน้านี้เป็นแค่การแสดงผล
 * - ข้อสอบมาทีละหน้า (exam.getItem) ไม่มีเฉลยหรือคะแนนที่ถูกต้องมาที่เบราว์เซอร์
 * - คำตอบเก็บในเครื่องก่อนเสมอ (takeStore) → ส่งแบบรวบ (หน่วง 3 วินาทีหลังพิมพ์/เลือก + ทุก 30 วินาที)
 *   เน็ตหลุดก็ทำต่อได้ คำตอบส่งตามไปเมื่อกลับมาออนไลน์ / รีเฟรชหน้าแล้วกด "ทำต่อ" คำตอบไม่หาย
 * - ออกจากหน้าสอบเกินกำหนด + ตั้งค่า "ล็อก" → Server หยุดการสอบชั่วคราว รอครูปลดล็อก (ไม่ลงโทษอัตโนมัติ)
 * - ลายน้ำชื่อนักเรียนและการกันคัดลอกเป็นแค่การยับยั้ง ไม่ใช่ความปลอดภัย และกันการโกงไม่ได้ 100%
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h;

  var T = null;   // สถานะของการสอบที่เปิดอยู่ (มีได้ครั้งละ 1)

  var MODE_TEXT = { ONE: 'ทีละข้อ', SECTION: 'ทีละตอน', ALL: 'ทุกข้อในหน้าเดียว' };
  var STATUS_TEXT = {
    saved: ['บันทึกแล้ว ✓', 'ok'], unsaved: ['รอบันทึก…', 'gray'], saving: ['กำลังบันทึก…', 'info'],
    offline: ['ออฟไลน์ — คำตอบเก็บในเครื่องแล้ว', 'warn'], error: ['บันทึกไม่สำเร็จ จะลองใหม่', 'error'],
    paused: ['หยุดชั่วคราว', 'warn']
  };

  /* ============================ เริ่ม: บัตรเข้าสอบ + กติกา ============================ */

  function render(params) {
    cleanup();
    var asgId = params[0];
    if (!asgId) return RLP.router.go('home');
    hideChrome(true);
    UI.mount(h('div', { class: 'take-wrap' }, UI.loading('กำลังเตรียมห้องสอบ…')));
    var t = RLP.state.entryTicket;
    if (t && t.assignmentId === asgId && t.exp > Date.now() + 5000 && t.rules) return rules(asgId, t);
    // รีเฟรชหน้า/กลับเข้ามาใหม่: ขอบัตรใหม่ (ทำต่อไม่ต้องใช้รหัสเข้าสอบ)
    RLP.api.call('exam.checkEntry', { assignmentId: asgId }).then(function (r) {
      var tk = { assignmentId: r.assignmentId, ticket: r.ticket, exp: Date.now() + r.expiresInSec * 1000, rules: r.rules, resume: r.resume };
      RLP.state.entryTicket = tk;
      rules(asgId, tk);
    }).catch(function (err) {
      if (RLP.api.isAuthError(err)) return;
      var msg = err.code === 'ACCESS_CODE_REQUIRED' ? 'กรุณากลับไปหน้าแรก กด "เข้าสอบ" แล้วใส่รหัสที่ครูประกาศ' : err.message;
      failPage('เข้าห้องสอบไม่ได้', msg);
    });
  }

  function failPage(title, msg) {
    hideChrome(false);
    UI.mount(h('div', { class: 'card narrow' }, h('h2', { text: title }), UI.alert('error', msg),
      h('div', { class: 'actions' }, h('a', { class: 'btn btn-primary', href: '#home', text: 'กลับหน้าแรก' }))));
  }

  function rules(asgId, tk) {
    var r = tk.rules || {};
    var kind = RLP.takeGuard.deviceKind();
    var devOk = !r.devices || r.devices.indexOf(kind) >= 0;
    var li = function (t) { return h('li', { text: t }); };
    var list = [
      li('มี ' + r.itemCount + ' ข้อ' + (r.fullScore ? ' คะแนนเต็ม ' + r.fullScore : '')),
      li('เวลาทำ ' + r.durationMin + ' นาที' + (r.extraMin ? ' (คุณได้เวลาเพิ่ม ' + r.extraMin + ' นาที)' : '') +
        ' เริ่มนับเมื่อกด "เริ่มทำข้อสอบ" และต้องส่งก่อนรอบปิด ' + RLP.util.thaiDateTime(r.closeAt)),
      li('แสดงข้อสอบ' + (MODE_TEXT[r.display] || '') + (r.allowBack ? ' ย้อนกลับไปแก้ข้อก่อนหน้าได้' : ' — ย้อนกลับไปข้อก่อนหน้าไม่ได้ ตรวจให้ดีก่อนกด "ถัดไป"')),
      li('ระบบบันทึกคำตอบให้อัตโนมัติ ถ้าเน็ตหลุดให้ทำต่อได้เลย คำตอบเก็บไว้ในเครื่องและส่งตามไปเมื่อเน็ตกลับมา'),
      li(r.maxLeaves === null || r.maxLeaves === undefined ? 'ระบบบันทึกทุกครั้งที่ออกจากหน้าสอบ (สลับแอป/แท็บ) ให้ครูเห็น'
        : 'ออกจากหน้าสอบ (สลับแอป/แท็บ) ได้ไม่เกิน ' + r.maxLeaves + ' ครั้ง' +
          (r.onExceed === 'LOCK' ? ' ถ้าเกิน การสอบจะหยุดชั่วคราวจนกว่าครูจะปลดล็อก' : ' ถ้าเกิน ระบบจะแจ้งครู')),
      li('อย่ากดปิดจอหรือสลับไปแอปอื่นระหว่างสอบ (นับเป็นการออกจากหน้าสอบ) — เปลี่ยนภาษาแป้นพิมพ์ได้ตามปกติ ไม่นับ' +
        (kind === 'COMPUTER' ? '' : ' ถ้าจอของเครื่องดับเองบ่อย ให้แตะจอเป็นระยะ หรือตั้งให้จอไม่ล็อกอัตโนมัติก่อนเริ่ม')),
      r.allowPaste ? null : li('ข้อสอบนี้ไม่อนุญาตให้วางข้อความ (Paste) ต้องพิมพ์เอง'),
      r.fullscreen && RLP.takeGuard.canFullscreen() ? li('ระบบจะเปิดโหมดเต็มจอ กรุณาอย่าออกจากโหมดเต็มจอระหว่างสอบ') : null,
      li('เมื่อหมดเวลา ระบบส่งคำตอบที่บันทึกไว้ให้อัตโนมัติ')
    ];
    var accept = h('input', { type: 'checkbox', name: 'acceptRules' });
    var err = h('div');
    var btn = h('button', { class: 'btn btn-primary btn-block', type: 'button', disabled: !tk.resume,
      text: tk.resume ? 'ทำต่อ' : 'เริ่มทำข้อสอบ' });
    accept.addEventListener('change', function () { btn.disabled = !accept.checked; });
    btn.addEventListener('click', function () {
      if (!tk.resume && !accept.checked) return;
      // ต้องขอเต็มจอจากการกดปุ่มโดยตรง (ก่อนรอ Server)
      if (r.fullscreen) RLP.takeGuard.fullscreen();
      if (!tk.idemKey) tk.idemKey = RLP.api.newIdemKey();
      UI.busy(btn, RLP.api.call('exam.start', { ticket: tk.ticket, assignmentId: asgId, acceptRules: true, deviceKind: kind },
        { idemKey: tk.idemKey }).then(function (v) {
        RLP.state.entryTicket = null;
        setup(asgId, v);
      }).catch(function (e) {
        if (RLP.api.isAuthError(e)) return;
        UI.clear(err).appendChild(UI.errorBox(e));
        if (e.code === 'FORBIDDEN') { // บัตรหมดอายุ/ใช้แล้ว → ขอใหม่
          RLP.state.entryTicket = null;
          err.appendChild(h('button', { class: 'btn', type: 'button', text: 'ลองใหม่', onclick: function () { render([asgId]); } }));
        }
      }), 'กำลังเปิดข้อสอบ…');
    });
    UI.mount(h('div', { class: 'take-wrap' }, h('div', { class: 'card take-rules' },
      h('h1', { text: r.title || 'แบบทดสอบ' }),
      tk.resume ? UI.alert('info', 'คุณเริ่มทำข้อสอบนี้ไว้แล้ว กด "ทำต่อ" เพื่อทำต่อจากเดิม เวลายังเดินต่อตามจริง') : null,
      devOk ? null : UI.alert('warn', 'ข้อสอบนี้ไม่ได้ตั้งให้ใช้กับอุปกรณ์ประเภทนี้ ถ้าเริ่มไม่ได้ กรุณาแจ้งครู'),
      r.instructions ? h('div', { class: 'take-instr', text: r.instructions }) : null,
      h('h2', { text: 'กติกา' }),
      h('ul', { class: 'take-rule-list' }, list),
      tk.resume ? null : h('label', { class: 'check take-accept' }, accept, ' อ่านและยอมรับกติกาแล้ว'),
      err, btn,
      h('div', { class: 'actions' }, h('a', { class: 'btn btn-ghost', href: '#home', text: 'ยังไม่เริ่ม กลับหน้าแรก' })))));
  }

  /* ============================ หน้าทำข้อสอบ ============================ */

  function setup(asgId, v) {
    cleanup();
    hideChrome(true);
    var store = RLP.takeStore.open(v.attemptId);
    T = {
      asgId: asgId, v: v, store: store, active: true,
      answers: store.merge(v.answers || {}, v.lastRev || 0, v.durableRevision || 0),
      sentRev: Number(v.lastRev) || 0, page: v.cur || 0, items: [], comps: {}, cache: {},
      status: v.status, endMs: Date.now() + (Number(v.remainingSec) || 0) * 1000,
      net: 'saved', inflight: false, again: false, saveTimer: null, syncTimer: null, tickTimer: null,
      leavesSeen: (v.security && v.security.leavesUsed) || 0, pageOpenedAt: Date.now(), stopped: false,
      syncSec: (v.timing && v.timing.syncSec) || 30, debounceSec: (v.timing && v.timing.debounceSec) || 3,
      submitting: false, timeUpSent: false
    };
    if (v.status !== 'IN_PROGRESS' && v.status !== 'PAUSED') return finish(null);

    RLP.takeGuard.start({
      allowPaste: !!(v.security && v.security.allowPaste),
      wantFullscreen: !!(v.security && v.security.fullscreen),
      isActive: function () { return !!(T && T.active && !T.stopped); },
      onEvent: function (type, extra) {
        if (!T) return;
        T.store.event(type, extra);
        if (type === 'LEAVE') syncSoon(0);              // ให้ Server นับทันที (อาจล็อก)
        else if (type === 'NET_ONLINE') syncSoon(0);    // ส่งคำตอบที่ค้างทันที
        else if (type === 'NET_OFFLINE') setNet('offline');
      }
    });

    // โครงหน้า
    T.el = {
      timer: h('span', { class: 'take-timer mono', 'aria-live': 'off' }),
      net: h('span', { class: 'take-net badge' }),
      progress: h('span', { class: 'take-progress small' }),
      notice: h('div', { class: 'take-notice' }),
      ann: h('div', { class: 'take-ann', 'aria-live': 'polite' }),   // Prompt 7: ประกาศจากครูคุมสอบ
      fs: h('fieldset', { class: 'take-fs' }),
      nav: h('div', { class: 'take-nav' })
    };
    var bar = h('div', { class: 'take-bar' },
      h('div', { class: 'take-bar-title' }, h('strong', { text: v.title }),
        h('span', { class: 'small muted', text: v.studentName + (v.studentCode ? ' · ' + v.studentCode : '') })),
      h('div', { class: 'take-bar-right' }, T.el.progress, T.el.net, T.el.timer));
    T.el.bar = bar;
    T.el.root = h('div', { class: 'take' }, bar, T.el.ann, T.el.notice, T.el.fs, T.el.nav, watermark(v.watermark));
    UI.mount(T.el.root);
    measureBar();
    if (window.ResizeObserver) new ResizeObserver(measureBar).observe(bar); // เวลา/สถานะทำให้แถบตัดบรรทัดได้
    drawPage(v.cur || 0, v.page || []);
    showNotices(v.notices);
    setNet(store.unsentCount(T.sentRev) ? 'unsaved' : 'saved');
    if (v.status === 'PAUSED') showPaused(true);
    if (store.pending(1).length || store.eventCount()) syncSoon(1);
    tick();
    T.syncTimer = setInterval(function () { sync(); }, T.syncSec * 1000);
    if (v.security && v.security.leavesUsed) {
      var mx = v.security.maxLeaves;
      notice('info', 'ทำต่อจากเดิม · ออกจากหน้าสอบไปแล้ว ' + v.security.leavesUsed + ' ครั้ง' + (mx !== null && mx !== undefined ? ' (อนุญาต ' + mx + ' ครั้ง)' : ''));
    }
  }

  /** ลายน้ำ: ชื่อ + รหัส + เลขการสอบ (ยับยั้งการถ่ายภาพหน้าจอส่งต่อ ไม่ใช่ความปลอดภัย) */
  function watermark(text) {
    var spans = [];
    for (var i = 0; i < 18; i++) spans.push(h('span', { text: text }));
    return h('div', { class: 'take-wm', 'aria-hidden': 'true' }, spans);
  }

  /** แสดงข้อสอบหน้าหนึ่ง */
  function drawPage(page, items) {
    var v = T.v;
    T.page = page;
    T.items = items;
    T.comps = {};
    T.pageOpenedAt = Date.now();
    if (v.allowBack) T.cache[page] = items;
    var fs = UI.clear(T.el.fs);
    var lastSec = null, hasText = false;
    var into = fs, left = 0; // กลุ่มคำถามของบทความที่กำลังวาง + จำนวนข้อที่เหลือในกลุ่ม
    var wide = items.some(function (it) { return !!it.passage; });
    T.el.root.classList.toggle('take-wide', wide);
    items.forEach(function (it) {
      var o = v.outline[it.index] || {};
      var sn = Number(o.section);
      var sec = isNaN(sn) ? null : (v.sections || [])[sn];
      if (sec && sn !== lastSec && (sec.name || sec.instructions)) {
        fs.appendChild(h('div', { class: 'take-section' }, sec.name ? h('h2', { text: sec.name }) : null,
          sec.instructions ? h('p', { class: 'muted', text: sec.instructions }) : null));
      }
      lastSec = sn;
      if (it.view && (it.view.type === 'FILL_BLANK' || it.view.type === 'SHORT_ANSWER')) hasText = true;
      if (it.passage) {
        into = passageGroup(it, fs);
        left = it.passage.count;
      } else if (left <= 0) {
        into = fs;
      }
      into.appendChild(itemCard(it, o));
      left--;
    });
    if (!items.length) fs.appendChild(UI.alert('info', 'ไม่มีข้อสอบในหน้านี้'));
    drawNav(hasText);
    updateProgress();
    window.scrollTo(0, 0);
  }

  /**
   * บทความ + คำถามของบทความนั้น — จอกว้าง: บทความซ้าย คำถามขวา เลื่อนแยกกัน
   * จอแคบ: บทความอยู่บน และมีปุ่ม "อ่านบทความ" ติดด้านบนตลอดช่วงคำถามของบทความนี้
   * @return กล่องสำหรับใส่คำถาม
   */
  function passageGroup(it, parent) {
    var p = it.passage;
    var label = 'อ่านบทความแล้วตอบคำถาม ' + RLP.passage.range(it.no, p.count);
    var open = h('button', { class: 'btn take-psg-open', type: 'button', text: '📖 อ่านบทความ', onclick: function () {
      UI.modal('บทความ', h('div', { class: 'take-psg-modal' }, RLP.passage.box(p, label)), [{ text: 'กลับไปตอบคำถาม', kind: 'btn-primary' }]);
    } });
    var qs = h('div', { class: 'take-psg-qs' }, h('div', { class: 'take-psg-bar' }, open));
    parent.appendChild(h('div', { class: 'take-psg' }, h('div', { class: 'card take-psg-text', tabindex: '0', role: 'region', 'aria-label': 'บทความ' },
      RLP.passage.box(p, label)), qs));
    return qs;
  }

  /** ความสูงแถบบน (ตัดบรรทัดได้บนมือถือ) → ตำแหน่งที่บทความ/ปุ่มอ่านบทความติดอยู่ */
  function measureBar() {
    if (!T || !T.el || !T.el.bar) return;
    T.el.root.style.setProperty('--take-bar-h', T.el.bar.offsetHeight + 'px');
  }
  window.addEventListener('resize', measureBar);

  function itemCard(it, o) {
    var idx = it.index;
    var holder = h('div', { class: 'take-q-body' });
    var markBtn = h('button', { class: 'btn btn-small btn-ghost take-mark', type: 'button' });
    var paintMark = function () {
      var on = T.store.marked(idx);
      markBtn.textContent = on ? '⚑ ทำเครื่องหมายไว้แล้ว' : '⚐ ทำเครื่องหมายไว้ดูอีกครั้ง';
      markBtn.classList.toggle('on', on);
    };
    markBtn.addEventListener('click', function () { T.store.mark(idx, !T.store.marked(idx)); paintMark(); });
    paintMark();
    var tools = h('div', { class: 'take-q-tools' }, markBtn);
    var draw = function (value) {
      UI.clear(holder);
      var comp = RLP.qtypes.render(it.view || {}, { name: 'q' + idx, value: value, letters: 'th',
        onChange: function (a) { answer(idx, a); } });
      T.comps[idx] = comp;
      holder.appendChild(comp.el);
    };
    draw(T.answers[idx]);
    var type = it.view && it.view.type;
    if (type === 'MC_SINGLE' || type === 'TRUE_FALSE') {
      tools.appendChild(h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: 'ล้างคำตอบ',
        onclick: function () { answer(idx, {}); draw({}); } }));
    }
    if (type === 'ORDERING') {
      // ลำดับเริ่มต้นยังไม่นับเป็นคำตอบ จนกว่าจะเลื่อนหรือกดยืนยัน
      tools.appendChild(h('button', { class: 'btn btn-small', type: 'button', text: 'ใช้ลำดับนี้เป็นคำตอบ',
        onclick: function () { answer(idx, T.comps[idx].getAnswer()); UI.toast('บันทึกลำดับแล้ว'); } }));
    }
    return h('div', { class: 'card take-q', 'data-index': String(idx) },
      h('div', { class: 'take-q-head' }, h('strong', { text: 'ข้อ ' + it.no }),
        o.score ? h('span', { class: 'small muted', text: '(' + o.score + ' คะแนน)' }) : null),
      holder, tools);
  }

  function drawNav(hasText) {
    var v = T.v, n = v.pages.length, p = T.page;
    var nav = UI.clear(T.el.nav);
    var last = p >= n - 1;
    UI.append(nav, [
      v.allowBack && p > 0 ? h('button', { class: 'btn', type: 'button', text: '← ก่อนหน้า', onclick: function () { goPage(p - 1); } }) : h('span'),
      h('button', { class: 'btn btn-ghost', type: 'button', text: n > 1 ? 'หน้า ' + (p + 1) + '/' + n + ' · ดูทุกข้อ' : 'ดูทุกข้อ', onclick: grid }),
      hasText ? RLP.cyr.toggleButton() : null,
      last ? h('button', { class: 'btn btn-primary', type: 'button', text: 'ส่งข้อสอบ', onclick: askSubmit })
        : h('button', { class: 'btn btn-primary', type: 'button', text: 'ถัดไป →', onclick: function () { nextPage(); } })
    ]);
  }

  /** ไปหน้าถัดไป (แบบห้ามย้อนกลับ: เตือนก่อนเพราะกลับมาไม่ได้) */
  function nextPage() {
    if (T.v.allowBack) return goPage(T.page + 1);
    var unanswered = T.items.filter(function (it) { return !answered(T.answers[it.index]); }).length;
    UI.confirm('ไปข้อถัดไป', (unanswered ? 'ยังมี ' + unanswered + ' ข้อในหน้านี้ที่ยังไม่ได้ตอบ ' : '') +
      'เมื่อไปหน้าถัดไปแล้วจะย้อนกลับมาแก้ไม่ได้', 'ไปต่อ').then(function (ok) { if (ok) goPage(T.page + 1); });
  }

  /** ตารางทุกข้อ: ตอบแล้ว / ยังไม่ตอบ / ทำเครื่องหมาย */
  function grid() {
    var v = T.v;
    var m = null;
    var btns = v.outline.map(function (o) {
      var pg = pageOf(o.index);
      var can = v.allowBack || pg === T.page;
      var cls = 'take-cell' + (answered(T.answers[o.index]) ? ' done' : '') + (T.store.marked(o.index) ? ' marked' : '') +
        (pg === T.page ? ' current' : '');
      return h('button', { class: cls, type: 'button', disabled: !can, text: String(o.no),
        'aria-label': 'ข้อ ' + o.no + (answered(T.answers[o.index]) ? ' ตอบแล้ว' : ' ยังไม่ตอบ'),
        onclick: function () { m.close(); if (pg !== T.page) goPage(pg); else scrollToItem(o.index); } });
    });
    m = UI.modal('ทุกข้อ', [
      h('p', { class: 'small muted', text: 'สีน้ำเงิน = ตอบแล้ว · ⚑ = ทำเครื่องหมายไว้' + (v.allowBack ? '' : ' · ข้อสอบนี้ย้อนกลับไม่ได้') }),
      h('div', { class: 'take-grid' }, btns)], [{ text: 'ปิด', kind: 'btn-ghost' }]);
  }

  function scrollToItem(index) {
    var el = T.el.fs.querySelector('[data-index="' + index + '"]');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function pageOf(index) {
    var pages = T.v.pages;
    for (var i = 0; i < pages.length; i++) if (pages[i].indexOf(index) >= 0) return i;
    return 0;
  }

  /** คำตอบนับว่า "ตอบแล้ว" (แสดงผลเท่านั้น Server นับเองตอนส่ง) */
  function answered(a) {
    if (!a) return false;
    if (a.choiceIds && a.choiceIds.length) return true;
    if (a.pairs && a.pairs.some(function (p) { return p.right; })) return true;
    if (a.order && a.order.length) return true;
    if (a.blanks && a.blanks.some(function (b) { return String(b.text || '').trim(); })) return true;
    return !!(a.text && String(a.text).trim());
  }

  function updateProgress() {
    var n = T.v.outline.length;
    var done = T.v.outline.filter(function (o) { return answered(T.answers[o.index]); }).length;
    T.el.progress.textContent = 'ตอบแล้ว ' + done + '/' + n;
  }

  /* ============================ คำตอบ + บันทึก ============================ */

  function answer(index, a) {
    if (!T || T.stopped || T.status !== 'IN_PROGRESS') return;
    T.answers[index] = a;
    T.store.set(index, a);
    updateProgress();
    if (T.net !== 'offline') setNet('unsaved');
    syncSoon(T.debounceSec);
  }

  function setNet(s) {
    if (!T) return;
    T.net = s;
    var x = STATUS_TEXT[s] || STATUS_TEXT.saved;
    T.el.net.textContent = x[0];
    T.el.net.className = 'take-net badge badge-' + x[1];
  }

  function syncSoon(sec) {
    if (!T || T.stopped) return;
    clearTimeout(T.saveTimer);
    T.saveTimer = setTimeout(function () { sync(); }, Math.max(0, sec) * 1000);
  }

  /** ข้อมูลที่แนบไปกับทุกคำขอระหว่างสอบ */
  function outbox(extra) {
    var p = { attemptId: T.v.attemptId, clientTime: new Date().toISOString() };
    var ans = T.status === 'IN_PROGRESS' ? T.store.pending(200) : [];
    var ev = T.store.peekEvents(100);
    if (ans.length) p.answers = ans;
    if (ev.length) p.events = ev;
    Object.keys(extra || {}).forEach(function (k) { p[k] = extra[k]; });
    return { payload: p, maxRev: ans.reduce(function (m, x) { return Math.max(m, x.rev); }, 0), evCount: ev.length };
  }

  /** หลัง Server ตอบรับ: ล้าง Event ที่ส่งแล้ว, คำตอบที่ลง Sheet แล้ว, ข้อที่ถูกปฏิเสธถาวร */
  function afterSend(box, r) {
    T.store.doneEvents(box.evCount);
    T.sentRev = Math.max(T.sentRev, box.maxRev);
    (r.rejected || []).forEach(function (x) {
      if (['LOCKED_ITEM', 'FORMAT', 'NO_ITEM'].indexOf(x.reason) >= 0) T.store.drop(x.index, box.maxRev);
    });
    T.store.ack(r.durableRevision);
    applyServer(r);
  }

  function sync() {
    if (!T || T.stopped || T.submitting) return;
    if (T.inflight) { T.again = true; return; }
    clearTimeout(T.saveTimer);
    var box = outbox();
    T.inflight = true;
    if (box.maxRev) setNet('saving');
    var mine = T;
    RLP.api.call('exam.sync', box.payload).then(function (r) {
      if (T !== mine || T.stopped) return;
      afterSend(box, r);
      if (T.status === 'IN_PROGRESS' || T.status === 'PAUSED') setNet(T.status === 'PAUSED' ? 'paused' : T.store.unsentCount(T.sentRev) ? 'unsaved' : 'saved');
    }).catch(function (err) {
      if (T !== mine) return;
      onError(err);
    }).finally(function () {
      if (T !== mine) return;
      T.inflight = false;
      if (T.again) { T.again = false; syncSoon(0.3); }
    });
  }

  /** ใช้ข้อมูลสถานะจาก Server (เวลา, สถานะ, การออกจากหน้าสอบ) */
  function applyServer(r) {
    if (typeof r.remainingSec === 'number') T.endMs = Date.now() + r.remainingSec * 1000;
    if (r.notices) showNotices(r.notices);
    if (r.leaves && r.leaves.used > T.leavesSeen) { T.leavesSeen = r.leaves.used; leaveNotice(r.leaves.used, r.leaves); }
    var was = T.status;
    if (r.status) T.status = r.status;
    if (r.status === 'PAUSED' && was !== 'PAUSED') showPaused(true);
    if (r.status === 'IN_PROGRESS' && was === 'PAUSED') { showPaused(false); UI.toast('ครูปลดล็อกแล้ว ทำข้อสอบต่อได้'); }
    if (r.status && r.status !== 'IN_PROGRESS' && r.status !== 'PAUSED') finish(null);
  }

  function onError(err) {
    if (!T) return;
    var c = err.code;
    if (c === 'NETWORK' || c === 'LOCK_TIMEOUT' || c === 'SERVER_BUSY') { setNet('offline'); syncSoon(10); return; }
    if (c === 'RATE_LIMITED') { syncSoon(err.retryAfterSec || 15); return; }
    if (c === 'TIME_UP' || c === 'ATTEMPT_DONE') { finish(null); return; }
    if (c === 'ATTEMPT_PAUSED') { T.status = 'PAUSED'; showPaused(true); return; }
    if (c === 'SESSION_MOVED') {
      stopAll();
      failPage('หน้านี้ใช้ต่อไม่ได้', 'มีการเข้าสอบนี้จากอุปกรณ์อื่น ให้ทำต่อที่อุปกรณ์ใหม่ ถ้าไม่ใช่คุณ ให้แจ้งครูทันที');
      return;
    }
    if (c === 'VERSION_MISMATCH') {
      // คำตอบยังอยู่ในเครื่องนี้ (takeStore) → รีเฟรชแล้วกด "ทำต่อ" ระบบส่งคำตอบที่ค้างให้เอง
      T.stopped = true;
      notice('error', 'ระบบมีเวอร์ชันใหม่ กรุณากด "รีเฟรชหน้าเว็บ" ด้านบน คำตอบที่ทำไว้เก็บอยู่ในเครื่องนี้ ไม่หาย', true);
      return;
    }
    if (RLP.api.isAuthError(err)) { stopAll(); return; }
    setNet('error');
    syncSoon(15);
  }

  /** ข้อความแจ้งเตือนบนหน้าสอบ */
  function notice(kind, text, sticky) {
    var n = UI.clear(T.el.notice);
    n.appendChild(UI.alert(kind, text));
    if (!sticky) setTimeout(function () { if (T && n.firstChild) UI.clear(n); }, 8000);
  }

  /* ---------------- ประกาศจากครูคุมสอบ (Prompt 7 D6) ---------------- */

  /** id ประกาศที่นักเรียนกด "รับทราบ" แล้ว (เก็บในเครื่องต่อ Attempt — แค่ความสะดวก ไม่ใช่ข้อมูลสำคัญ) */
  function seenKey() { return 'rlp.notice.seen.' + T.v.attemptId; }
  function seenIds() {
    try { return JSON.parse(window.sessionStorage.getItem(seenKey()) || '[]'); } catch (e) { return []; }
  }
  function markSeen(id) {
    var ids = seenIds();
    if (ids.indexOf(id) < 0) ids.push(id);
    try { window.sessionStorage.setItem(seenKey(), JSON.stringify(ids.slice(-20))); } catch (e) { /* ไม่เป็นไร */ }
  }

  /** แสดงประกาศที่ยังไม่ได้กดรับทราบ (ใหม่สุดอยู่บน) */
  function showNotices(list) {
    if (!T || !T.el || !Array.isArray(list)) return;
    var seen = seenIds();
    var unseen = list.filter(function (n) { return n && n.id && seen.indexOf(n.id) < 0; }).reverse();
    var box = UI.clear(T.el.ann);
    var fresh = unseen.filter(function (n) { return !T.noticeShown || T.noticeShown.indexOf(n.id) < 0; });
    T.noticeShown = unseen.map(function (n) { return n.id; });
    unseen.forEach(function (n) {
      var item = h('div', { class: 'alert alert-info take-ann-item', role: 'status' },
        h('strong', { text: '📢 ประกาศจากครู ' }), h('span', { class: 'small muted', text: RLP.proctor ? RLP.proctor.hms(n.at) : '' }),
        h('div', { class: 'take-ann-text', text: n.text }),
        h('button', { class: 'btn btn-small', type: 'button', text: 'รับทราบ', onclick: function () { markSeen(n.id); box.removeChild(item); } }));
      box.appendChild(item);
    });
    if (fresh.length && T.v && T.noticeInit) UI.toast('มีประกาศใหม่จากครู');
    T.noticeInit = true;
  }

  function leaveNotice(used, info) {
    var max = info ? info.max : T.v.security.maxLeaves;
    var text = 'ระบบบันทึกว่าคุณออกจากหน้าสอบ ' + used + ' ครั้ง' + (max !== null && max !== undefined ? ' (อนุญาต ' + max + ' ครั้ง)' : '');
    if (info && info.exceeded) text += info.onExceed === 'LOCK' ? ' — เกินกำหนดแล้ว' : ' — เกินกำหนดแล้ว ระบบแจ้งครูให้พิจารณา';
    UI.modal('ออกจากหน้าสอบ', [h('p', { text: text }), h('p', { class: 'muted', text: 'กรุณาอยู่ในหน้าสอบจนส่งข้อสอบ' })],
      [{ text: 'เข้าใจแล้ว', kind: 'btn-primary' }]);
  }

  function showPaused(on) {
    if (!T) return;
    T.el.fs.disabled = !!on;
    if (on) {
      setNet('paused');
      notice('warn', 'การสอบถูกหยุดชั่วคราว (ครูล็อก หรือออกจากหน้าสอบเกินที่กำหนด) กรุณาแจ้งครู เมื่อครูปลดล็อก หน้านี้จะทำต่อได้เอง (ได้เวลาที่ถูกหยุดคืน)', true);
      clearInterval(T.syncTimer);
      T.syncTimer = setInterval(function () { sync(); }, 10000);
    } else {
      UI.clear(T.el.notice);
      clearInterval(T.syncTimer);
      T.syncTimer = setInterval(function () { sync(); }, T.syncSec * 1000);
      setNet('saved');
    }
  }

  /* ============================ เปลี่ยนหน้า ============================ */

  function goPage(n) {
    if (!T || T.stopped || n < 0 || n >= T.v.pages.length || n === T.page) return;
    if (T.status === 'PAUSED') return UI.toast('การสอบหยุดชั่วคราว รอครูปลดล็อก', 'error');
    // เวลาที่ใช้กับหน้านี้ (เฉพาะทีละข้อ) — เป็นข้อมูลให้ครู
    if (T.v.display === 'ONE' && T.items[0]) {
      T.store.event('ITEM_TIME', { index: T.items[0].index, sec: Math.min(86400, Math.round((Date.now() - T.pageOpenedAt) / 1000)) });
    }
    var cached = T.v.allowBack ? T.cache[n] : null;
    if (cached) { drawPage(n, cached); syncSoon(0.5); return; }
    var box = outbox({ page: n });
    var mine = T;
    T.inflight = true;
    T.el.fs.classList.add('busy');
    RLP.api.call('exam.getItem', box.payload).then(function (r) {
      if (T !== mine || T.stopped) return;
      afterSend(box, r);
      setNet(T.store.unsentCount(T.sentRev) ? 'unsaved' : 'saved');
      if (T.status === 'IN_PROGRESS') drawPage(r.page, r.items || []);
    }).catch(function (err) {
      if (T !== mine) return;
      if (err.code === 'ITEM_NOT_ALLOWED') { UI.toast(err.message, 'error'); return; }
      if (err.code === 'NETWORK') { setNet('offline'); UI.toast('เน็ตหลุด ยังเปิดหน้าถัดไปไม่ได้ คำตอบเก็บไว้ในเครื่องแล้ว ลองอีกครั้ง', 'error'); return; }
      onError(err);
    }).finally(function () {
      if (T !== mine) return;
      T.inflight = false;
      T.el.fs.classList.remove('busy');
    });
  }

  /* ============================ เวลา ============================ */

  function tick() {
    if (!T || T.stopped) return;
    var left = Math.max(0, Math.round((T.endMs - Date.now()) / 1000));
    var mm = Math.floor(left / 60), ss = left % 60;
    T.el.timer.textContent = '⏱ ' + (mm >= 60 ? Math.floor(mm / 60) + ':' + pad(mm % 60) : mm) + ':' + pad(ss);
    T.el.timer.className = 'take-timer mono' + (left <= 60 ? ' danger' : left <= 300 ? ' warn' : '');
    if (left === 300 && !T.warned5) { T.warned5 = true; notice('warn', 'เหลือเวลา 5 นาที'); }
    if (left <= 0 && T.status === 'IN_PROGRESS' && !T.timeUpSent) {
      T.timeUpSent = true;
      notice('warn', 'หมดเวลา กำลังส่งคำตอบ…', true);
      T.el.fs.disabled = true;
      submit(true);
    }
    T.tickTimer = setTimeout(tick, 1000 - (Date.now() % 1000) + 20);
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* ============================ ส่งข้อสอบ ============================ */

  function askSubmit() {
    var miss = T.v.outline.filter(function (o) { return !answered(T.answers[o.index]); }).map(function (o) { return o.no; });
    var marked = T.v.outline.filter(function (o) { return T.store.marked(o.index); }).map(function (o) { return o.no; });
    UI.modal('ส่งข้อสอบ', [
      h('p', { text: 'ตอบแล้ว ' + (T.v.outline.length - miss.length) + ' จาก ' + T.v.outline.length + ' ข้อ' }),
      miss.length ? UI.alert('warn', 'ยังไม่ได้ตอบข้อ ' + miss.join(', ')) : null,
      marked.length ? h('p', { class: 'small muted', text: 'ทำเครื่องหมายไว้: ข้อ ' + marked.join(', ') }) : null,
      h('p', { text: 'เมื่อส่งแล้วจะกลับมาแก้ไม่ได้' })], [
      { text: 'กลับไปทำต่อ', kind: 'btn-ghost' },
      { text: 'ยืนยันส่งข้อสอบ', kind: 'btn-primary', onClick: function (close) { close(); submit(false); } }]);
  }

  function submit(auto) {
    if (!T || T.submitting) return;
    T.submitting = true;
    clearTimeout(T.saveTimer);
    var key = T.store.submitKey();
    var box = outbox({ submitKey: key });
    var mine = T;
    if (!auto) notice('info', 'กำลังส่งข้อสอบ…', true);
    RLP.api.call('exam.submit', box.payload, { idemKey: key }).then(function (s) {
      if (T !== mine) return;
      T.store.doneEvents(box.evCount);
      finish(s);
    }).catch(function (err) {
      if (T !== mine) return;
      T.submitting = false;
      if (err.code === 'ATTEMPT_DONE' || err.code === 'TIME_UP') return finish(null);
      if (err.code === 'ATTEMPT_PAUSED') { T.status = 'PAUSED'; showPaused(true); return; }
      if (err.code === 'NETWORK' || err.code === 'LOCK_TIMEOUT') {
        notice('error', 'ส่งไม่สำเร็จเพราะเน็ตหลุด คำตอบยังอยู่ในเครื่องนี้' + (auto ? ' ระบบจะลองส่งใหม่เอง' : ' กด "ส่งข้อสอบ" อีกครั้ง'), true);
        if (auto) setTimeout(function () { if (T === mine) submit(true); }, 10000);
        return;
      }
      onError(err);
    });
  }

  /**
   * จบการสอบ: แสดงหน้า "ส่งแล้ว" (ไม่มีคะแนน — ตรวจใน Prompt 9)
   * @param {Object=} s สรุปจาก exam.submit (ถ้าไม่มี จะขอจาก Server ด้วยคีย์เดิม = ได้ผลเดิม ไม่ส่งซ้ำ)
   */
  function finish(s) {
    if (!T) return;
    var mine = T;
    if (!s) {
      if (T.finishing) return;
      T.finishing = true;
      T.stopped = true;
      var key = T.store.submitKey();
      RLP.api.call('exam.submit', { attemptId: T.v.attemptId, submitKey: key }, { idemKey: key })
        .then(function (x) { if (T === mine) { T.finishing = false; finish(x); } })
        .catch(function () { if (T === mine) { T.finishing = false; finish({ status: 'SUBMITTED', itemCount: T.v.itemCount }); } });
      return;
    }
    var title = T.v.title;
    T.store.clear();
    stopAll();
    hideChrome(false);
    var timed = s.status === 'TIMED_OUT';
    UI.mount(h('div', { class: 'take-wrap' }, h('div', { class: 'card take-done center' },
      h('div', { class: 'take-done-icon', text: '✓' }),
      h('h1', { text: timed ? 'หมดเวลา ระบบส่งคำตอบให้แล้ว' : 'ส่งข้อสอบแล้ว' }),
      h('p', { text: title }),
      typeof s.answered === 'number' ? h('p', { class: 'big', text: 'ตอบ ' + s.answered + ' จาก ' + s.itemCount + ' ข้อ' }) : null,
      s.submittedAt ? h('p', { class: 'small muted', text: 'ส่งเมื่อ ' + RLP.util.thaiDateTime(s.submittedAt) }) : null,
      h('p', { class: 'muted', text: 'คะแนนจะแจ้งเมื่อครูตรวจและประกาศผล' }),
      h('a', { class: 'btn btn-primary', href: '#home', text: 'กลับหน้าแรก' }))));
  }

  /* ============================ เก็บกวาด ============================ */

  function stopAll() {
    if (!T) return;
    T.stopped = true;
    T.active = false;
    clearTimeout(T.saveTimer);
    clearTimeout(T.tickTimer);
    clearInterval(T.syncTimer);
    RLP.takeGuard.stop();
    if (RLP.cyr.isOpen()) RLP.cyr.hide();
  }

  function cleanup() {
    if (T) {
      // ส่งคำตอบที่ค้างครั้งสุดท้าย (ถ้าไม่สำเร็จ คำตอบยังอยู่ในเครื่อง กด "ทำต่อ" แล้วส่งให้เอง)
      if (!T.stopped) { try { sync(); } catch (e) { /* ไม่เป็นไร */ } }
      stopAll();
    }
    T = null;
  }

  /** ซ่อนเมนูด้านบนระหว่างสอบ (กันกดออกจากระบบ/ไปหน้าอื่นโดยไม่ตั้งใจ) */
  function hideChrome(on) {
    var bar = document.getElementById('topbar');
    if (bar) bar.hidden = !!on || !RLP.session.isLoggedIn();
    document.body.classList.toggle('taking', !!on);
  }

  // ออกจากหน้าสอบด้วยปุ่มย้อนกลับของเบราว์เซอร์ → หยุดตัวจับเวลา/การเฝ้า (คำตอบอยู่ในเครื่อง กด "ทำต่อ" ได้)
  window.addEventListener('hashchange', function () {
    if (T && window.location.hash.indexOf('#take/') !== 0) { cleanup(); hideChrome(false); }
  });
  // เตือนก่อนปิดแท็บระหว่างสอบ (บางเบราว์เซอร์ไม่แสดง)
  window.addEventListener('beforeunload', function (e) {
    if (T && T.active && !T.stopped) { e.preventDefault(); e.returnValue = ''; }
  });

  RLP.router.add('take', { render: render, perm: 'exam.take', mode: 'write' });
})();
