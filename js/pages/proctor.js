/**
 * proctor.js — คุมสอบสด (Prompt 7)
 *   ใช้ในหน้า #round/<id> (rounds.js เรียก RLP.proctor.drawLive)
 *   - ตารางผู้สอบแบบสด: ธง แดง/ส้ม/เหลือง/เทา, ทำถึงข้อไหน, ตอบแล้วกี่ข้อ, ออกนอกหน้า, เห็นล่าสุด
 *   - กดชื่อนักเรียน → หน้าต่างรายคน: ไทม์ไลน์ + ปุ่ม ล็อก/ปลดล็อก/เพิ่มเวลา/รีเซ็ตเครื่อง/บังคับส่ง/ยกเลิกการสอบครั้งนี้
 *   - ปุ่มทั้งห้อง: ประกาศถึงผู้สอบ, เพิ่มเวลาทุกคน, ปลดล็อกทุกคนที่ถูกหยุด (2027-01-01: เรียก exam.unlock ทีละคน
 *     ด้วยเหตุผลเดียวกัน — Server ตรวจสิทธิ์ คืนเวลา และบันทึก AuditLog ของแต่ละคนเหมือนกดปลดเอง)
 * ทุกปุ่มต้องใส่เหตุผล (Server บันทึก AuditLog) การซ่อนปุ่มเป็นแค่ความสะดวก Server ตรวจสิทธิ์และสถานะเองทุกคำขอ
 * ธงเป็น "ข้อบ่งชี้ให้ครูพิจารณา" ไม่ใช่หลักฐาน ระบบไม่ลงโทษหรือยกเลิกการสอบเอง
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h;

  /* ---------------- ป้ายภาษาไทย ---------------- */

  var FLAG = {
    R: { dot: '🔴', label: 'แดง', kind: 'error', tip: 'ควรตรวจสอบทันที' },
    O: { dot: '🟠', label: 'ส้ม', kind: 'warn', tip: 'น่าสงสัย' },
    Y: { dot: '🟡', label: 'เหลือง', kind: 'warn', tip: 'สังเกต' },
    I: { dot: '⚪', label: 'เทา', kind: 'gray', tip: 'ข้อมูลประกอบ (เช่น ครูรีเซ็ตเครื่องให้เอง)' }
  };

  var EVENT = {
    ENTRY_OK: 'ผ่านประตูเข้าสอบ', CODE_FAIL: 'ใส่รหัสเข้าสอบผิด', CODE_LOCKED: 'ใส่รหัสผิดเกินกำหนด (ถูกล็อก 10 นาที)',
    RULES_ACCEPTED: 'ยอมรับกติกา', START: 'เริ่มทำข้อสอบ', RESUME: 'กลับมาทำต่อ', DEVICE_CHANGE: 'เปลี่ยนเครื่อง/เบราว์เซอร์',
    LEAVE: 'ออกจากหน้าสอบ', FULLSCREEN_EXIT: 'ออกจากโหมดเต็มจอ', PASTE: 'วางข้อความ', COPY_BLOCKED: 'พยายามคัดลอก',
    KEY_SHORTCUT: 'กดปุ่มลัด', NET_OFFLINE: 'เน็ตหลุด', NET_ONLINE: 'เน็ตกลับมา', NET_GAP: 'ขาดการติดต่อ',
    ITEM_TIME: 'เวลาต่อข้อ', ITEM_DENIED: 'เปิดข้อที่ปิดแล้วไม่ได้', LATE_REJECTED: 'ส่งคำตอบหลังหมดเวลา (ไม่รับ)',
    RATE_LIMITED: 'ส่งคำขอถี่ผิดปกติ', LOCKED_BY_SYSTEM: 'ระบบหยุดชั่วคราว', UNLOCKED: 'ครูปลดล็อก',
    SUBMIT: 'ส่งข้อสอบ', AUTO_SUBMIT: 'ระบบส่งเมื่อหมดเวลา',
    LOCKED_BY_TEACHER: 'ครูล็อก (หยุดชั่วคราว)', DEVICE_RESET: 'ครูรีเซ็ตเครื่อง', FORCE_SUBMIT: 'ครูบังคับส่ง',
    ATTEMPT_CANCELLED: 'ครูยกเลิกการสอบครั้งนี้', TIME_EXTENDED: 'ครูเพิ่มเวลา'
  };
  var EVENT_KIND = {
    CODE_FAIL: 'warn', CODE_LOCKED: 'error', DEVICE_CHANGE: 'warn', LEAVE: 'warn', FULLSCREEN_EXIT: 'warn', PASTE: 'warn',
    COPY_BLOCKED: 'warn', KEY_SHORTCUT: 'warn', NET_OFFLINE: 'gray', NET_GAP: 'gray', RATE_LIMITED: 'error',
    LOCKED_BY_SYSTEM: 'error', LOCKED_BY_TEACHER: 'error', ATTEMPT_CANCELLED: 'error', FORCE_SUBMIT: 'info',
    SUBMIT: 'ok', AUTO_SUBMIT: 'ok', START: 'info', UNLOCKED: 'info', TIME_EXTENDED: 'info', DEVICE_RESET: 'info'
  };

  function eventLabel(t) { return EVENT[t] || t; }

  /** รายละเอียดสั้นของ Event (ตัวเลขจาก Server) */
  function eventDetail(e) {
    var d = e.detail || {}, out = [];
    if (typeof d.sec === 'number') out.push(d.sec + ' วินาที');
    if (typeof d.len === 'number') out.push(d.len + ' ตัวอักษร');
    if (typeof d.index === 'number') out.push('ข้อ ' + (d.index + 1));
    if (typeof d.min === 'number') out.push('+' + d.min + ' นาที');
    if (d.key === 'blocked') out.push('ถูกกันไว้');
    if (d.from) out.push('จากสถานะ ' + ((RLP.rounds.STUDENT[d.from] || [d.from])[0]));
    return out.join(' · ');
  }

  function flagDot(f) {
    var x = FLAG[(f && f.level) || ''];
    if (!x) return h('span', { class: 'flag flag-none', title: 'ไม่มีเหตุผิดปกติ', text: '–' });
    return h('span', { class: 'flag flag-' + f.level, title: x.tip + ': ' + (f.reasons || []).map(function (r) { return r.text; }).join(' / '),
      'aria-label': 'ธง' + x.label, text: x.dot });
  }

  /** "เมื่อ 2 นาทีที่แล้ว" เทียบกับเวลา Server (ไม่ใช้นาฬิกาเครื่องครู) */
  function ago(iso, serverIso) {
    if (!iso) return '';
    var a = Date.parse(iso), b = serverIso ? Date.parse(serverIso) : Date.now();
    if (isNaN(a) || isNaN(b)) return '';
    var s = Math.max(0, Math.round((b - a) / 1000));
    if (s < 60) return s + ' วินาทีที่แล้ว';
    if (s < 3600) return Math.floor(s / 60) + ' นาทีที่แล้ว';
    return RLP.util.thaiDateTime(iso);
  }

  var TIME = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  function hms(iso) { var d = iso ? new Date(iso) : null; return d && !isNaN(d.getTime()) ? TIME.format(d) : ''; }

  function canWrite() { return RLP.session.can('proctor', 'write'); }
  var LIVE = { IN_PROGRESS: 1, PAUSED: 1 };

  /* ---------------- หน้าต่างคำสั่ง (เหตุผล + นาที) ---------------- */

  /**
   * opts: { title, message, okText, danger, minutes (true = ต้องใส่นาที), maxMin, run(vals) → Promise, done(result) }
   * ปุ่มยืนยันขึ้นวงหมุน (UI.busy) ระหว่างรอ Server
   */
  function actionModal(opts) {
    var ta = h('textarea', { rows: 2, maxlength: 300, placeholder: 'เหตุผล (บันทึกในประวัติ อย่างน้อย 3 ตัวอักษร)' });
    var mins = opts.minutes ? h('input', { type: 'number', min: 1, max: opts.maxMin || 60, step: 1, value: opts.defaultMin || 5, inputmode: 'numeric' }) : null;
    var quick = mins ? h('div', { class: 'row-actions' }, [5, 10, 15].map(function (n) {
      return h('button', { class: 'btn btn-small', type: 'button', text: '+' + n + ' นาที', onclick: function () { mins.value = n; } });
    })) : null;
    var err = h('div');
    var running = false;
    var m = UI.modal(opts.title, [opts.message ? h('p', { text: opts.message }) : null,
      mins ? UI.field('เพิ่มกี่นาที (1–' + (opts.maxMin || 60) + ')', mins) : null, quick,
      UI.field('เหตุผล', ta), opts.extra || null, err], [
      { text: 'ยกเลิก', kind: 'btn-ghost' },
      { text: opts.okText, kind: opts.danger ? 'btn-danger' : 'btn-primary', onClick: function (close) {
        if (running) return;
        UI.clear(err);
        var reason = ta.value.trim();
        var vals = { reason: reason };
        if (mins) {
          vals.minutes = Number(mins.value);
          if (!(vals.minutes >= 1 && vals.minutes <= (opts.maxMin || 60)) || Math.floor(vals.minutes) !== vals.minutes) {
            err.appendChild(UI.alert('error', 'จำนวนนาทีต้องเป็นเลขเต็ม 1–' + (opts.maxMin || 60))); return;
          }
        }
        if (reason.length < 3) { err.appendChild(UI.alert('error', 'กรุณาระบุเหตุผลอย่างน้อย 3 ตัวอักษร')); return; }
        running = true;
        UI.busy(okBtn, opts.run(vals).then(function (r) { close(); if (opts.done) opts.done(r); })
          .catch(function (x) { err.appendChild(UI.errorBox(x)); }).finally(function () { running = false; }));
      } }]);
    var okBtn = m.footer.lastChild;
    return m;
  }

  /* ---------------- ตารางสด ---------------- */

  var FILTERS = [
    { key: '', label: 'ทั้งหมด' }, { key: 'flag', label: 'มีธง' }, { key: 'live', label: 'กำลังสอบ' },
    { key: 'not', label: 'ยังไม่เข้า' }, { key: 'done', label: 'ส่งแล้ว' }
  ];
  function pass(f, s) {
    if (f === 'flag') return s.flag && (s.flag.level === 'R' || s.flag.level === 'O' || s.flag.level === 'Y');
    if (f === 'live') return !!LIVE[s.status];
    if (f === 'not') return s.status === 'NOT_STARTED' || s.status === 'ABSENT';
    if (f === 'done') return ['SUBMITTED', 'TIMED_OUT', 'PENDING_REVIEW', 'GRADED'].indexOf(s.status) >= 0;
    return true;
  }

  /**
   * วาดส่วน "ผู้สอบ" ของหน้า #round/<id>
   * @param {Element} box  ที่วาง
   * @param {Object} m     ผล assign.monitor
   * @param {Object} asg   ผล assign.get (assignment)
   * @param {Function} refresh  ถามสถานะใหม่ทันที
   */
  function drawLive(box, m, asg, refresh) {
    RLP.state.proctorFilter = RLP.state.proctorFilter || '';
    var f = RLP.state.proctorFilter;
    var c = m.counts;
    var tile = function (n, label, kind, filterKey) {
      return h(filterKey !== undefined ? 'button' : 'div', { class: 'stat stat-' + (kind || 'gray') + (filterKey !== undefined ? ' stat-btn' : ''),
        type: filterKey !== undefined ? 'button' : null,
        onclick: filterKey !== undefined ? function () { RLP.state.proctorFilter = filterKey; drawLive(box, m, asg, refresh); } : null },
      h('strong', { text: String(n) }), h('span', { text: label }));
    };
    var stats = h('div', { class: 'stats' },
      tile(c.eligible, 'มีสิทธิ์สอบ', 'gray', ''), tile(c.inProgress, 'กำลังสอบ', 'info', 'live'),
      tile(c.submitted, 'ส่งแล้ว', 'ok', 'done'), tile(c.notEntered, 'ยังไม่เข้า', c.notEntered ? 'warn' : 'gray', 'not'),
      c.absent ? tile(c.absent, 'ขาดสอบ', 'error') : null,
      tile((c.flagR || 0), '🔴 ควรตรวจทันที', c.flagR ? 'error' : 'gray', 'flag'),
      tile((c.flagO || 0), '🟠 น่าสงสัย', c.flagO ? 'warn' : 'gray', 'flag'),
      tile((c.flagY || 0), '🟡 สังเกต', 'gray', 'flag'));

    var active = m.active !== false && m.phase === 'OPEN';
    var roomBtns = [];
    if (canWrite() && active) {
      roomBtns.push(h('button', { class: 'btn', type: 'button', text: '📢 ประกาศถึงผู้สอบ', onclick: function () { announce(m, refresh); } }));
      roomBtns.push(h('button', { class: 'btn', type: 'button', text: '⏱ เพิ่มเวลาทุกคน', onclick: function () { extendAll(m, refresh); } }));
    }
    var paused = m.students.filter(function (s) { return s.status === 'PAUSED' && s.attemptId; });
    if (canWrite() && paused.length) {
      roomBtns.push(h('button', { class: 'btn btn-primary', type: 'button', text: '🔓 ปลดล็อกทุกคนที่ถูกหยุด (' + paused.length + ')',
        onclick: function () { unlockAll(paused, refresh); } }));
    }
    if (m.canTimeline) {
      roomBtns.push(h('a', { class: 'btn' + (m.phase === 'CLOSED' ? ' btn-primary' : ''), href: '#integrity/' + encodeURIComponent(m.assignmentId),
        text: '📊 รายงานความผิดปกติ' }));
    }

    var rows = m.students.filter(function (s) { return pass(f, s); });
    var cols = [
      { label: 'ธง', class: 'col-flag', get: function (s) { return flagDot(s.flag); } },
      { label: 'เลขที่', get: function (s) { return s.classNo || '-'; } },
      { label: 'ชื่อ', get: function (s) {
        var name = s.attemptId && m.canTimeline
          ? h('button', { class: 'linkbtn', type: 'button', text: s.name || s.studentCode, onclick: function () { openStudent(s, m, asg, refresh); } })
          : h('span', { text: s.name || s.studentCode });
        return h('span', null, name, h('div', { class: 'small muted' }, h('span', { class: 'mono', text: s.studentCode }),
          s.groupName ? ' · ' + s.groupName : ''));
      } },
      { label: 'สถานะ', get: function (s) {
        var marks = [];
        if (s.deviceChanged) marks.push(UI.badge('เปลี่ยนเครื่อง', 'warn'));
        return h('span', { class: 'mon-status' }, RLP.rounds.studentBadge(s.status), marks.map(function (b) { return [' ', b]; }),
          s.flag && s.flag.reasons && s.flag.reasons.length
            ? h('div', { class: 'small flag-why', text: s.flag.reasons.slice(0, 2).map(function (r) { return r.text; }).join(' · ') }) : null);
      } },
      { label: 'ทำถึง', get: function (s) {
        if (!s.itemCount) return h('span', { class: 'muted', text: '-' });
        return h('span', { class: 'small' }, 'ตอบ ' + s.answered + '/' + s.itemCount,
          LIVE[s.status] && s.pageCount > 1 ? h('div', { class: 'muted', text: 'หน้า ' + s.page + '/' + s.pageCount + ' (ข้อ ' + s.itemNo + ')' }) : null);
      } },
      { label: 'ออกนอกหน้า', get: function (s) {
        if (!s.leaves) return h('span', { class: 'muted', text: '0' });
        return h('span', { class: s.leaves >= 3 ? 'text-warn' : '' }, s.leaves + ' ครั้ง',
          s.leaveSec ? h('div', { class: 'small muted', text: 'รวม ' + s.leaveSec + ' วินาที' }) : null);
      } },
      { label: 'เห็นล่าสุด', get: function (s) {
        if (LIVE[s.status]) return h('span', { class: 'small', text: ago(s.lastSeenAt, m.serverTime) || '-' });
        var t = s.submittedAt ? 'ส่ง ' + RLP.util.thaiDateTime(s.submittedAt) : '';
        return h('span', { class: 'small muted', text: t });
      } },
      { label: '', get: function (s) {
        var out = [];
        if (s.status === 'PAUSED' && s.attemptId && canWrite()) {
          out.push(h('button', { class: 'btn btn-small btn-primary', type: 'button', text: 'ปลดล็อก', onclick: function () { unlock(s, refresh); } }));
        }
        if (s.attemptId && m.canTimeline) {
          out.push(h('button', { class: 'btn btn-small', type: 'button', text: 'จัดการ', onclick: function () { openStudent(s, m, asg, refresh); } }));
        }
        return out.length ? h('div', { class: 'row-actions' }, out) : null;
      } }
    ];

    UI.clear(box);
    UI.append(box, [
      h('div', { class: 'card' },
        h('div', { class: 'mon-head' }, h('h2', { text: 'คุมสอบ' }),
          h('span', { class: 'small muted', text: 'อัปเดต ' + RLP.util.thaiDateTime(m.builtAt) + ' · รีเฟรชเองทุก ' + m.pollSec + ' วินาที' })),
        stats,
        roomBtns.length ? h('div', { class: 'actions room-actions' }, roomBtns) : null,
        noticeList(m),
        UI.tabs(FILTERS, f, function (k) { RLP.state.proctorFilter = k; drawLive(box, m, asg, refresh); }),
        UI.table(cols, rows, m.students.length ? 'ไม่มีนักเรียนในกลุ่มนี้' : 'ยังไม่มีนักเรียนในรอบนี้ (ตรวจกลุ่มเรียนว่ามีรายชื่อหรือไม่)'),
        h('p', { class: 'hint' }, 'ธง: 🔴 ควรตรวจทันที · 🟠 น่าสงสัย · 🟡 สังเกต · ⚪ ข้อมูลประกอบ — ข้อมูลอาจช้ากว่าจริงไม่เกิน 1 นาที'),
        h('p', { class: 'hint disclaimer', text: m.disclaimer || '' }))
    ]);
  }

  function noticeList(m) {
    var list = (m.notices || []).slice().reverse();
    if (!list.length) return null;
    return h('details', { class: 'notices' }, h('summary', { text: 'ประกาศที่ส่งแล้ว (' + list.length + ')' }),
      h('ul', null, list.map(function (n) {
        return h('li', null, h('span', { class: 'small muted', text: hms(n.at) + ' ' }), n.text);
      })));
  }

  /* ---------------- คำสั่งทั้งห้อง ---------------- */

  function announce(m, refresh) {
    var ta = h('textarea', { rows: 3, maxlength: 200, placeholder: 'เช่น เหลือเวลา 10 นาที ตรวจคำตอบก่อนส่ง' });
    var count = h('div', { class: 'hint', text: '0/200' });
    ta.addEventListener('input', function () { count.textContent = ta.value.length + '/200'; });
    var err = h('div');
    var running = false;
    var md = UI.modal('ประกาศถึงผู้สอบ', [h('p', { text: 'ข้อความจะขึ้นที่หน้าสอบของนักเรียนทุกคนในรอบนี้ภายในประมาณ 30 วินาที (ไม่แสดงชื่อครู)' }),
      ta, count, err], [
      { text: 'ยกเลิก', kind: 'btn-ghost' },
      { text: 'ส่งประกาศ', kind: 'btn-primary', onClick: function (close) {
        if (running) return;
        UI.clear(err);
        var t = ta.value.trim();
        if (!t) { err.appendChild(UI.alert('error', 'กรุณาพิมพ์ข้อความ')); return; }
        running = true;
        UI.busy(md.footer.lastChild, RLP.api.call('proctor.announce', { assignmentId: m.assignmentId, text: t }).then(function () {
          close(); UI.toast('ส่งประกาศแล้ว'); refresh();
        }).catch(function (x) { err.appendChild(UI.errorBox(x)); }).finally(function () { running = false; }));
      } }]);
  }

  function extendAll(m, refresh) {
    var n = m.counts.inProgress || 0;
    actionModal({ title: 'เพิ่มเวลาทุกคน', okText: 'เพิ่มเวลา', minutes: true, maxMin: m.extendMaxMin || 60, defaultMin: 5,
      message: 'เพิ่มเวลาทำข้อสอบให้นักเรียนที่กำลังสอบอยู่ทุกคน (ตอนนี้ ' + n + ' คน) ถ้าเวลาเกินเวลาปิดรอบ ระบบเลื่อนเวลาปิดให้เอง',
      run: function (v) { return RLP.api.call('proctor.extendAll', { assignmentId: m.assignmentId, minutes: v.minutes, reason: v.reason }); },
      done: function (r) { UI.toast('เพิ่มเวลาแล้ว ' + r.extended + ' คน' + (r.skipped ? ' (ข้าม ' + r.skipped + ' คน เพราะเพิ่มเวลาเต็มแล้ว)' : '')); refresh(); } });
  }

  /**
   * ปลดล็อกทุกคนที่ถูกหยุด: ใส่เหตุผลครั้งเดียว แล้วเรียก exam.unlock ทีละคนตามลำดับ (ไม่ยิงพร้อมกัน ลดภาระ Server)
   * คนที่ปลดไม่ได้ (เช่น หมดเวลา/ถูกปลดไปแล้ว) ข้ามไปคนถัดไป แล้วสรุปให้ครูดูท้ายสุด
   */
  function unlockAll(list, refresh) {
    var prog = h('p', { class: 'small muted', text: '' });
    actionModal({ title: 'ปลดล็อกทุกคนที่ถูกหยุด (' + list.length + ' คน)', okText: 'ปลดล็อกทั้งหมด', extra: prog,
      message: 'นักเรียนที่ถูกหยุดชั่วคราวทุกคนในตารางจะทำต่อได้ และได้เวลาที่ถูกหยุดคืน ระบบบันทึกเหตุผลนี้ในประวัติของแต่ละคน',
      run: function (v) {
        var ok = 0, failed = [];
        var step = function (i) {
          if (i >= list.length) return Promise.resolve({ ok: ok, failed: failed });
          var s = list[i];
          prog.textContent = 'กำลังปลดล็อก ' + (i + 1) + '/' + list.length + ': ' + (s.name || s.studentCode);
          return RLP.api.call('exam.unlock', { attemptId: s.attemptId, reason: v.reason }).then(function () { ok++; }, function (e) {
            if (RLP.api.isAuthError(e)) throw e; // หมดเวลาเข้าสู่ระบบ: หยุดทั้งหมด
            failed.push((s.name || s.studentCode) + ' (' + (e.message || e.code) + ')');
          }).then(function () { return step(i + 1); });
        };
        return step(0);
      },
      done: function (r) {
        if (r.failed.length) {
          UI.toast('ปลดล็อกแล้ว ' + r.ok + ' คน · ไม่สำเร็จ ' + r.failed.length + ' คน: ' + r.failed.join(', '), 'error');
        } else {
          UI.toast('ปลดล็อกแล้ว ' + r.ok + ' คน');
        }
        refresh();
      } });
  }

  /* ---------------- รายคน ---------------- */

  function unlock(s, refresh) {
    actionModal({ title: 'ปลดล็อก: ' + (s.name || s.studentCode), okText: 'ปลดล็อก',
      message: 'นักเรียนทำต่อได้ทันที และได้เวลาที่ถูกหยุดคืน',
      run: function (v) { return RLP.api.call('exam.unlock', { attemptId: s.attemptId, reason: v.reason }); },
      done: function (r) { UI.toast('ปลดล็อกแล้ว' + (r && r.refundMin ? ' (คืนเวลา ' + r.refundMin + ' นาที)' : '')); refresh(); } });
  }

  /** คำสั่งที่ใช้ได้ตามสถานะ (Server ตรวจซ้ำเสมอ) */
  function actionsFor(st, m, close, refresh) {
    var id = st.attemptId, name = st.name || st.studentCode;
    var after = function (msg) { return function () { close(); UI.toast(msg); refresh(); }; };
    var call = function (action, extra) { return function (v) { var p = { attemptId: id, reason: v.reason }; if (extra) extra(p, v); return RLP.api.call(action, p); }; };
    var list = [];
    if (st.status === 'IN_PROGRESS') {
      list.push({ text: '🔒 ล็อก (หยุดชั่วคราว)', go: function () {
        actionModal({ title: 'ล็อก: ' + name, okText: 'ล็อก', message: 'นักเรียนจะตอบต่อไม่ได้จนกว่าครูจะปลดล็อก เวลาที่ถูกหยุดจะคืนให้ตอนปลดล็อก',
          run: call('proctor.lock'), done: after('ล็อกแล้ว') });
      } });
    }
    if (st.status === 'PAUSED') {
      list.push({ text: '🔓 ปลดล็อก', primary: true, go: function () { close(); unlock(st, refresh); } });
    }
    if (LIVE[st.status]) {
      list.push({ text: '⏱ เพิ่มเวลา', go: function () {
        actionModal({ title: 'เพิ่มเวลา: ' + name, okText: 'เพิ่มเวลา', minutes: true, maxMin: m.extendMaxMin || 60, defaultMin: 5,
          message: 'เพิ่มเวลาให้นักเรียนคนนี้ (ถ้าเกินเวลาปิดรอบ ระบบเลื่อนเวลาปิดให้คนนี้เอง)',
          run: call('proctor.extend', function (p, v) { p.minutes = v.minutes; }), done: after('เพิ่มเวลาแล้ว') });
      } });
      list.push({ text: '📱 รีเซ็ตเครื่อง', go: function () {
        actionModal({ title: 'รีเซ็ตเครื่อง: ' + name, okText: 'รีเซ็ต',
          message: 'ใช้เมื่อเครื่องนักเรียนเสีย/แบตหมด: ระบบออกจากระบบทุกเครื่องของนักเรียนคนนี้ ให้นักเรียนเข้าสู่ระบบที่เครื่องใหม่แล้วทำต่อได้ คำตอบที่บันทึกแล้วไม่หาย (การเปลี่ยนเครื่องภายใน 15 นาทีหลังรีเซ็ตจะขึ้นเป็นธงเทา)',
          run: call('proctor.resetDevice'), done: after('รีเซ็ตแล้ว ให้นักเรียนเข้าสู่ระบบที่เครื่องใหม่') });
      } });
      list.push({ text: '📨 บังคับส่ง', go: function () {
        actionModal({ title: 'บังคับส่ง: ' + name, okText: 'บังคับส่ง', danger: true,
          message: 'ระบบส่งข้อสอบของนักเรียนคนนี้ทันทีจากคำตอบที่บันทึกแล้ว นักเรียนจะทำต่อไม่ได้ (คำตอบที่ยังไม่ถึง Server จะไม่ถูกนับ)',
          run: call('proctor.forceSubmit'), done: after('ส่งแล้ว') });
      } });
    }
    if (st.status && st.status !== 'CANCELLED' && st.status !== 'GRADED' && st.status !== 'NOT_STARTED' && st.status !== 'ABSENT') {
      list.push({ text: '✖ ยกเลิกการสอบครั้งนี้', danger: true, go: function () {
        actionModal({ title: 'ยกเลิกการสอบครั้งนี้: ' + name, okText: 'ยกเลิกการสอบครั้งนี้', danger: true,
          message: 'การสอบครั้งนี้จะไม่นับ (คำตอบทุกข้อยังเก็บไว้ ไม่ลบ) ถ้ารอบยังเปิดอยู่ นักเรียนเข้าสอบใหม่ได้ ใช้เมื่อครูตัดสินแล้วเท่านั้น',
          run: call('proctor.cancelAttempt'),
          done: function (r) { close(); UI.toast('ยกเลิกแล้ว' + (r && r.canRetake ? ' — นักเรียนเข้าสอบใหม่ได้' : '')); refresh(); } });
      } });
    }
    return list;
  }

  /** หน้าต่างรายคน: ข้อมูลสด + ไทม์ไลน์ + ปุ่มคำสั่ง */
  function openStudent(s, m, asg, refresh) {
    var body = h('div', { class: 'stu-modal' }, UI.loading('กำลังโหลดไทม์ไลน์…'));
    var md = UI.modal((s.name || s.studentCode) + ' · ' + s.studentCode, body, [{ text: 'ปิด', kind: 'btn-ghost' }]);
    RLP.api.call('proctor.timeline', { attemptId: s.attemptId }).then(function (t) {
      var st = { attemptId: t.attemptId, status: t.attempt.status, name: t.student.name, studentCode: t.student.studentCode };
      var acts = canWrite() ? actionsFor(st, m, md.close, refresh) : [];
      var reasons = (t.flag.reasons || []);
      var evRows = t.events.slice().reverse();
      UI.clear(body);
      UI.append(body, [
        h('div', { class: 'stu-head' }, flagDot(t.flag), ' ', RLP.rounds.studentBadge(t.attempt.status),
          h('span', { class: 'small muted', text: ' ครั้งที่ ' + t.attempt.attemptNo + (t.attempt.set ? ' · ชุด ' + t.attempt.set : '') +
            (t.attempt.extensionMin ? ' · เวลาเพิ่ม +' + t.attempt.extensionMin + ' นาที' : '') })),
        h('dl', { class: 'kv' },
          h('dt', { text: 'ทำถึง' }), h('dd', { text: s.itemCount ? 'ตอบ ' + (s.answered || 0) + '/' + s.itemCount + ' ข้อ' : '-' }),
          h('dt', { text: 'เริ่ม' }), h('dd', { text: t.attempt.startedAt ? RLP.util.thaiDateTime(t.attempt.startedAt) : '-' }),
          h('dt', { text: t.attempt.submittedAt ? 'ส่ง' : 'หมดเวลา' }),
          h('dd', { text: RLP.util.thaiDateTime(t.attempt.submittedAt || t.attempt.endsAt) || '-' })),
        reasons.length ? h('div', { class: 'flag-box' }, h('strong', { text: 'ข้อบ่งชี้' }),
          h('ul', null, reasons.map(function (r) { return h('li', null, flagDot({ level: r.level, reasons: [] }), ' ', r.text); }))) : null,
        acts.length ? h('div', { class: 'stu-actions' }, acts.map(function (a) {
          return h('button', { class: 'btn ' + (a.primary ? 'btn-primary' : a.danger ? 'btn-danger-outline' : ''), type: 'button', text: a.text, onclick: a.go });
        })) : null,
        h('p', null, h('a', { href: '#integrity-student/' + encodeURIComponent(t.attemptId), onclick: function () { md.close(); },
          text: '🖨 สรุปรายคน (พิมพ์ประกอบการพิจารณา)' })),
        h('h3', { text: 'ไทม์ไลน์ (ล่าสุดอยู่บน)' + (t.eventTotal > t.events.length ? ' — แสดง ' + t.events.length + ' จาก ' + t.eventTotal : '') }),
        timelineTable(evRows),
        h('p', { class: 'hint disclaimer', text: t.disclaimer })
      ]);
    }).catch(function (x) { UI.clear(body).appendChild(UI.errorBox(x)); });
  }

  /** ตารางไทม์ไลน์: เวลา Server + เวลาเครื่อง (ถ้าต่างกันมากแสดงให้เห็น) */
  function timelineTable(evs) {
    return UI.table([
      { label: 'เวลา', class: 'mono small', get: function (e) {
        var sv = hms(e.serverTime), cl = hms(e.clientTime);
        return h('span', null, sv, cl && cl !== sv ? h('div', { class: 'muted', title: 'เวลาตามเครื่องนักเรียน', text: '(เครื่อง ' + cl + ')' }) : null);
      } },
      { label: 'เหตุการณ์', get: function (e) { return UI.badge(eventLabel(e.type), EVENT_KIND[e.type] || 'gray'); } },
      { label: 'รายละเอียด', class: 'small', get: function (e) { return eventDetail(e); } }
    ], evs, 'ยังไม่มีเหตุการณ์');
  }

  RLP.proctor = { drawLive: drawLive, flagDot: flagDot, eventLabel: eventLabel, eventDetail: eventDetail, timelineTable: timelineTable,
    hms: hms, FLAG: FLAG, actionModal: actionModal };
})();
