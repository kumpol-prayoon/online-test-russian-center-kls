/**
 * scores.js — คะแนนของรอบสอบ (Prompt 9)
 *   #scores/<assignmentId>        ตารางคะแนนทั้งห้อง + สถิติ + เผยแพร่คะแนน
 *                                  (ตัวเลือกขั้นสูงซ่อนไว้: วิเคราะห์รายข้อ, ให้คะแนนฟรี/ตัดข้อ, ตรวจใหม่ตามเฉลยที่แก้)
 *   #score-review/<assignmentId>  ข้อที่รอครูตรวจ: ตรวจทีละข้อ ข้ามคน จัดกลุ่มคำตอบที่เหมือนกัน
 *   #score-attempt/<attemptId>    รายคนรายข้อ + แก้คะแนน (ต้องมีเหตุผล) + ประวัติการเปลี่ยนคะแนน
 *
 * Server เป็นผู้คำนวณคะแนนทั้งหมด หน้านี้แสดงผลและส่งคำสั่งเท่านั้น
 * ทุกการเปลี่ยนคะแนนบันทึกลง ScoreHistory + AuditLog ที่ Server (คะแนนเดิมไม่ถูกลบ)
 * เฉลยแสดงเฉพาะผู้มีสิทธิ์ answerKey.view (Server ตัดสินและส่งมาเองเท่านั้น)
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h;

  var ITEM_STATUS = {
    AUTO: ['ตรวจอัตโนมัติ', 'gray'], NEEDS_REVIEW: ['รอครูตรวจ', 'warn'], CONFIRMED: ['ครูตรวจแล้ว', 'ok'],
    OVERRIDDEN: ['ครูแก้คะแนน', 'info'], FREE: ['ให้คะแนนฟรี', 'info'], DROPPED: ['ตัดข้อ', 'gray'], VOID: ['ยกเลิก', 'error']
  };
  var ADJUST = { FREE: ['ให้คะแนนฟรีทุกคน', 'info'], DROP: ['ตัดข้อนี้ออก', 'gray'] };
  var ACTION = {
    AUTO_GRADE: 'ตรวจอัตโนมัติ', REVIEW: 'ครูตรวจ', OVERRIDE: 'ครูแก้คะแนน', ITEM_FREE: 'ให้คะแนนฟรี', ITEM_DROP: 'ตัดข้อ',
    ITEM_RESTORE: 'คืนข้อ', REGRADE: 'ตรวจใหม่ตามเฉลยที่แก้', ATTEMPT_CANCELLED: 'ยกเลิกการสอบ'
  };
  var SHOW = { IMMEDIATE: 'ทันทีที่ส่ง', AFTER_CLOSE: 'หลังปิดรอบสอบ', ON_RELEASE: 'เมื่อครูกดเผยแพร่' };
  var POLICY = { HIGHEST: 'ครั้งที่ได้คะแนนสูงสุด', LATEST: 'ครั้งล่าสุด', AVERAGE: 'ค่าเฉลี่ย', FIRST: 'ครั้งแรก' };
  var TYPE = {
    MC_SINGLE: 'ปรนัย', MC_MULTI: 'ปรนัยหลายคำตอบ', TRUE_FALSE: 'ถูก/ผิด', MATCHING: 'จับคู่', ORDERING: 'เรียงลำดับ',
    FILL_BLANK: 'เติมคำ', SHORT_ANSWER: 'ตอบสั้น'
  };

  function num(x) { return x === null || x === undefined || x === '' ? '-' : String(x); }
  function scoreText(p, max, pct) {
    if (p === null || p === undefined) return '-';
    return num(p) + '/' + num(max) + (pct !== null && pct !== undefined ? ' (' + pct + '%)' : '');
  }
  function statusBadge(s) { var x = ITEM_STATUS[s] || [s || '-', 'gray']; return UI.badge(x[0], x[1]); }
  function back(href, text) { return h('p', null, h('a', { href: href, text: text })); }
  function fail(title, err, link) { UI.mount(UI.pageHeader(title), UI.errorBox(err), link); }

  /* ---------------- แปลงคำตอบ/เฉลยเป็นข้อความอ่านง่าย ---------------- */

  function textOf(list, id) {
    for (var i = 0; i < (list || []).length; i++) if (list[i].id === id) return list[i].text || id;
    return id;
  }

  /** คำตอบนักเรียน (ID จริง) → ข้อความ */
  function answerText(it, a) {
    if (!a) return '';
    var o = it.options || {};
    switch (it.type) {
      case 'MC_SINGLE': case 'MC_MULTI': case 'TRUE_FALSE':
        return (a.choiceIds || []).map(function (id) { return textOf(o.choices, id); }).join(', ');
      case 'MATCHING':
        return (a.pairs || []).map(function (p) { return textOf(o.left, p.left) + ' → ' + textOf(o.right, p.right); }).join(' · ');
      case 'ORDERING':
        return (a.order || []).map(function (id, i) { return (i + 1) + ') ' + textOf(o.items, id); }).join('  ');
      case 'FILL_BLANK':
        return (a.blanks || []).map(function (b, i) { return '[' + (i + 1) + '] ' + (b.text || ''); }).join('  ');
      case 'SHORT_ANSWER': return String(a.text || '');
      default: return '';
    }
  }

  /** เฉลย (KeyJSON) → ข้อความ (ส่งมาเฉพาะผู้มีสิทธิ์ดูเฉลย) */
  function keyText(it, k) {
    if (!k) return '';
    var o = it.options || {};
    switch (it.type) {
      case 'MC_SINGLE': case 'MC_MULTI': case 'TRUE_FALSE':
        return (k.correct || []).map(function (id) { return textOf(o.choices, id); }).join(', ');
      case 'MATCHING':
        return Object.keys(k.pairs || {}).map(function (l) { return textOf(o.left, l) + ' → ' + textOf(o.right, k.pairs[l]); }).join(' · ');
      case 'ORDERING':
        return (k.order || []).map(function (id, i) { return (i + 1) + ') ' + textOf(o.items, id); }).join('  ');
      case 'FILL_BLANK':
        return Object.keys(k.blanks || {}).map(function (id, i) { return '[' + (i + 1) + '] ' + [].concat(k.blanks[id]).join(' / '); }).join('  ');
      case 'SHORT_ANSWER': return [].concat(k.accepted || []).join(' / ');
      default: return '';
    }
  }

  /* ======================= #scores/<id> ======================= */

  var cur = { id: '', data: null, advOpen: false };

  /** keepAdv = เปิดส่วนขั้นสูงค้างไว้หลังทำรายการในส่วนนั้น */
  function renderRound(params, keepAdv) {
    cur.id = params[0] || '';
    cur.advOpen = keepAdv === true;
    UI.mount(UI.pageHeader('คะแนน'), UI.loading('กำลังโหลดคะแนน… (ระบบตรวจข้อที่ยังไม่ได้ตรวจให้ก่อน อาจใช้เวลาสักครู่)'));
    RLP.api.call('score.round', { assignmentId: cur.id }).then(function (d) { cur.data = d; drawRound(); }).catch(function (err) {
      fail('คะแนน', err, back('#round/' + encodeURIComponent(cur.id), '‹ กลับหน้ารอบสอบ'));
    });
  }

  function drawRound() {
    var d = cur.data;
    var c = d.counts, st = d.stats || {};
    var flash = RLP.router.takeFlash();
    var actions = [h('button', { class: 'btn', type: 'button', text: '↻ รีเฟรช', onclick: function () { renderRound([cur.id]); } })];
    // Prompt 10: ส่งออก CSV (Server ตรวจสิทธิ์ export อีกครั้ง)
    if (RLP.session.can('export', 'read') && RLP.reports) {
      actions.push(h('button', { class: 'btn', type: 'button', text: '⬇ ส่งออก CSV', onclick: function () { RLP.reports.openRoundExport(d.assignmentId, d.title); } }));
    }

    var stats = h('div', { class: 'stats' },
      stat(c.graded + '/' + c.eligible, 'ตรวจเสร็จ', 'ok'),
      c.pending ? stat(c.pending, 'รอครูตรวจ', 'warn') : null,
      c.notSubmitted ? stat(c.notSubmitted, 'ยังไม่ส่ง/ขาดสอบ', 'gray') : null,
      st.n ? stat(st.mean, 'คะแนนเฉลี่ย (เต็ม ' + d.fullScore + ')', 'info') : null,
      st.n ? stat(st.max + ' / ' + st.min, 'สูงสุด / ต่ำสุด', 'info') : null);

    var pendingBox = d.pendingItems ? h('div', { class: 'alert alert-warn' },
      h('span', { text: 'มีคำตอบรอครูตรวจ ' + d.pendingItems + ' รายการ (เติมคำ/ตอบสั้นที่ระบบตัดสินเองไม่ได้) ' }),
      d.canGrade ? h('a', { class: 'btn btn-primary btn-small', href: '#score-review/' + encodeURIComponent(d.assignmentId), text: 'ตรวจเลย' }) : null) : null;

    var cols = [
      { label: 'เลขที่', get: function (s) { return s.classNo || '-'; } },
      { label: 'ชื่อ', get: function (s) {
        var name = s.name || s.studentCode;
        return h('span', null, s.attemptId ? h('a', { href: '#score-attempt/' + encodeURIComponent(s.attemptId), text: name }) : h('span', { text: name }),
          h('div', { class: 'small muted' }, h('span', { class: 'mono', text: s.studentCode }), s.groupName ? ' · ' + s.groupName : ''));
      } },
      { label: 'สถานะ', get: function (s) { return RLP.rounds.studentBadge ? RLP.rounds.studentBadge(s.status) : s.status; } },
      { label: 'คะแนน', get: function (s) {
        if (s.state === 'READY') return h('strong', { text: scoreText(s.points, s.max, s.percent) });
        if (s.state === 'PENDING') return h('span', { class: 'text-warn', text: 'รอตรวจ ' + (s.pendingItems || '') + ' ข้อ' });
        return h('span', { class: 'muted', text: '-' });
      } },
      { label: 'ครั้งที่สอบ', class: 'small', get: function (s) {
        if (s.attempts.length < 2) return '';
        return h('span', null, s.attempts.map(function (a, i) {
          return h('span', null, i ? ' · ' : '', h('a', { href: '#score-attempt/' + encodeURIComponent(a.attemptId),
            text: '#' + a.no + ' ' + (a.points === null ? '-' : a.points + '/' + a.max) }));
        }));
      } }
    ];

    UI.mount(
      UI.pageHeader('คะแนน: ' + d.title, 'คะแนนเต็ม ' + d.fullScore + ' · ใช้' + (POLICY[d.attemptPolicy] || d.attemptPolicy) +
        ' (ถ้าสอบหลายครั้ง)', actions),
      flash ? UI.alert('ok', flash) : null,
      pendingBox,
      h('div', { class: 'card' }, stats, releaseBox(d)),
      h('div', { class: 'card' }, h('h2', { text: 'คะแนนรายคน' }),
        h('p', { class: 'hint', text: 'กดชื่อเพื่อดูคำตอบรายข้อและแก้คะแนน' }),
        UI.table(cols, d.students, 'ยังไม่มีผู้สอบ')),
      advanced(d),
      back('#round/' + encodeURIComponent(d.assignmentId), '‹ กลับหน้ารอบสอบ'));
  }

  function stat(v, label, kind) {
    return h('div', { class: 'stat stat-' + (kind || 'info') }, h('strong', { text: String(v) }), h('span', { text: label }));
  }

  /** นักเรียนเห็นคะแนนเมื่อไร + ปุ่มเผยแพร่ (เฉพาะแบบ "เมื่อครูกดเผยแพร่") */
  function releaseBox(d) {
    var line = d.visibleToStudents ? 'นักเรียนเห็นคะแนนรวมของตัวเองแล้ว (ไม่เห็นเฉลยและคะแนนรายข้อ)' :
      'นักเรียนยังไม่เห็นคะแนน · ตั้งค่าให้เห็น' + (SHOW[d.showScore] || d.showScore);
    var btn = null;
    if (d.showScore === 'ON_RELEASE' && d.canGrade) {
      var rel = !d.releasedAt;
      btn = h('button', { class: 'btn ' + (rel ? 'btn-primary' : 'btn-ghost'), type: 'button', text: rel ? 'เผยแพร่คะแนนให้นักเรียน' : 'ยกเลิกการเผยแพร่',
        onclick: function (ev) {
          var b = ev.currentTarget;
          var ask = rel ? UI.confirm('เผยแพร่คะแนน', 'นักเรียนจะเห็นคะแนนรวมของตัวเองทันที' +
            (d.pendingItems ? ' (ยังมีข้อรอตรวจ คนที่ยังตรวจไม่ครบจะเห็น "รอครูตรวจ")' : ''), 'เผยแพร่') :
            UI.confirm('ยกเลิกการเผยแพร่', 'นักเรียนจะไม่เห็นคะแนนจนกว่าจะเผยแพร่อีกครั้ง', 'ยกเลิกการเผยแพร่', true);
          ask.then(function (ok) {
            if (!ok) return;
            UI.busy(b, RLP.api.call('score.release', { assignmentId: d.assignmentId, release: rel }).then(function () {
              UI.toast(rel ? 'เผยแพร่คะแนนแล้ว' : 'ยกเลิกการเผยแพร่แล้ว');
              renderRound([d.assignmentId]);
            }).catch(function (e) { UI.toast(e.message, 'error'); }));
          });
        } });
    }
    return h('div', { class: 'release-box' }, h('p', { class: 'small', text: line }), btn);
  }

  /* ---------- ตัวเลือกขั้นสูง (ซ่อนไว้) ---------- */

  function advanced(d) {
    var itemCols = [
      { label: 'ข้อ', get: function (q) { return q.no; } },
      { label: 'คำถาม', class: 'small', get: function (q) {
        return h('span', null, h('span', { text: q.stemText || '-' }), h('div', { class: 'muted', text: (TYPE[q.type] || q.type) + ' · เต็ม ' + q.max }),
          q.newerKey ? UI.badge('เฉลยถูกแก้ภายหลัง', 'warn') : null);
      } },
      { label: 'ตอบถูก', get: function (q) { return q.correctPct === null ? '-' : q.correctPct + '%'; } },
      { label: 'เฉลี่ย', get: function (q) { return num(q.avgPoints); } },
      { label: 'รอตรวจ', get: function (q) { return q.pending || ''; } },
      { label: '', get: function (q) {
        if (q.adjust) {
          var x = ADJUST[q.adjust] || [q.adjust, 'gray'];
          return h('span', null, UI.badge(x[0], x[1]), d.canEdit ? h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: 'คืนข้อ',
            onclick: function () { itemAdjust(d, q, 'NONE'); } }) : null);
        }
        if (!d.canEdit) return '';
        return h('span', { class: 'btn-row' },
          h('button', { class: 'btn btn-small', type: 'button', text: 'ให้ฟรี', title: 'ให้คะแนนเต็มข้อนี้ทุกคน', onclick: function () { itemAdjust(d, q, 'FREE'); } }),
          h('button', { class: 'btn btn-small', type: 'button', text: 'ตัดข้อ', title: 'ไม่นับข้อนี้ (คะแนนเต็มลดลง)', onclick: function () { itemAdjust(d, q, 'DROP'); } }));
      } }
    ];
    var regrade = null;
    if (d.regradeAvailable && d.canEdit) {
      regrade = h('div', { class: 'alert alert-info' },
        h('span', { text: 'มีเฉลยที่ถูกแก้หลังสอบ ' + d.regradeAvailable + ' ข้อ ' }),
        h('button', { class: 'btn btn-small btn-primary', type: 'button', text: 'ดูผลถ้าตรวจใหม่', onclick: function (ev) { regradePreview(d, ev.currentTarget); } }));
    }
    return h('details', { class: 'card advanced', open: cur.advOpen || null }, h('summary', { text: 'ตัวเลือกขั้นสูง: วิเคราะห์รายข้อ / ให้คะแนนฟรี / ตัดข้อ / ตรวจใหม่' }),
      h('p', { class: 'hint', text: '"ให้ฟรี" = ทุกคนได้คะแนนเต็มข้อนั้น · "ตัดข้อ" = ไม่นับข้อนั้น (คะแนนเต็มลดลง) · คำตอบเดิมไม่ถูกลบ กด "คืนข้อ" เพื่อย้อนได้' }),
      regrade,
      UI.table(itemCols, d.items, 'ยังไม่มีข้อมูล'));
  }

  function itemAdjust(d, q, mode) {
    var title = mode === 'FREE' ? 'ให้คะแนนฟรีข้อ ' + q.no : mode === 'DROP' ? 'ตัดข้อ ' + q.no : 'คืนข้อ ' + q.no;
    var msg = mode === 'FREE' ? 'ทุกคนที่สอบจะได้คะแนนเต็มข้อนี้ (' + q.max + ' คะแนน)' :
      mode === 'DROP' ? 'ข้อนี้จะไม่นับคะแนน คะแนนเต็มลดลง ' + q.max + ' คะแนน' : 'กลับไปใช้คะแนนที่ตรวจไว้เดิมของข้อนี้';
    UI.askReason(title, msg, 'ยืนยัน').then(function (reason) {
      if (!reason) return;
      RLP.api.call('score.item.adjust', { assignmentId: d.assignmentId, questionId: q.questionId, mode: mode, reason: reason }).then(function () {
        UI.toast('บันทึกแล้ว คำนวณคะแนนรวมใหม่แล้ว');
        renderRound([d.assignmentId], true);
      }).catch(function (e) { UI.toast(e.message, 'error'); });
    });
  }

  function regradePreview(d, btn) {
    UI.busy(btn, RLP.api.call('score.regrade.preview', { assignmentId: d.assignmentId }).then(function (p) {
      if (!p.changes && !p.questions.length) { UI.toast('ไม่มีคะแนนที่เปลี่ยน'); return; }
      var list = h('ul', null, p.questions.map(function (q) {
        return h('li', { text: 'ข้อ ' + q.no + ' (เฉลยรุ่น ' + q.fromVersion + ' → ' + q.toVersion + '): คะแนนเปลี่ยน ' + q.changes + ' คน' +
          (q.delta ? ', รวม ' + (q.delta > 0 ? '+' : '') + q.delta + ' คะแนน' : '') + (q.skippedTeacher ? ' · ข้าม ' + q.skippedTeacher + ' คนที่ครูตรวจ/แก้เองแล้ว' : '') });
      }));
      var reason = h('textarea', { rows: 2, maxlength: 300, placeholder: 'เหตุผล เช่น แก้เฉลยข้อ 5 ที่พิมพ์ผิด' });
      var err = h('div', { class: 'field-error' });
      UI.modal('ตรวจใหม่ตามเฉลยที่แก้', [
        h('p', { text: 'นักเรียนได้รับผล ' + p.attemptsAffected + ' คน · คะแนนเปลี่ยน ' + p.changes + ' รายการ' }), list,
        h('p', { class: 'hint', text: 'คะแนนเดิมยังอยู่ในประวัติ ข้อที่ครูตรวจหรือแก้เองแล้วจะไม่ถูกเปลี่ยน' }), reason, err], [
        { text: 'ยกเลิก', kind: 'btn-ghost' },
        { text: 'ตรวจใหม่', kind: 'btn-primary', onClick: function (close) {
          var r = reason.value.trim();
          if (r.length < 3) { err.textContent = 'กรุณาระบุเหตุผลอย่างน้อย 3 ตัวอักษร'; return; }
          RLP.api.call('score.regrade.apply', { assignmentId: d.assignmentId, previewKey: p.previewKey, reason: r }).then(function (x) {
            close();
            UI.toast('ตรวจใหม่แล้ว: คะแนนเปลี่ยน ' + x.itemsChanged + ' รายการ');
            renderRound([d.assignmentId], true);
          }).catch(function (e) {
            if (e.code === 'CONFLICT') { close(); UI.toast('ข้อมูลเปลี่ยนระหว่างนี้ กรุณากดดูผลใหม่อีกครั้ง', 'error'); renderRound([d.assignmentId]); return; }
            err.textContent = e.message;
          });
        } }]);
    }).catch(function (e) { UI.toast(e.message, 'error'); }));
  }

  /* ======================= #score-review/<id> ======================= */

  var rv = { id: '' };

  function renderReview(params) {
    rv.id = params[0] || '';
    UI.mount(UI.pageHeader('ตรวจข้อที่รอครู'), UI.loading('กำลังโหลด…'));
    RLP.api.call('score.reviewQueue', { assignmentId: rv.id }).then(drawReview).catch(function (err) {
      fail('ตรวจข้อที่รอครู', err, back('#scores/' + encodeURIComponent(rv.id), '‹ กลับหน้าคะแนน'));
    });
  }

  function drawReview(d) {
    var backTo = back('#scores/' + encodeURIComponent(d.assignmentId), '‹ กลับหน้าคะแนน');
    if (!d.questions.length) {
      UI.mount(UI.pageHeader('ตรวจข้อที่รอครู'), UI.alert('ok', 'ตรวจครบแล้ว ไม่มีข้อที่รอครูตรวจ'), backTo);
      return;
    }
    UI.mount(UI.pageHeader('ตรวจข้อที่รอครู', 'เหลือ ' + d.total + ' คำตอบ · คำตอบที่เหมือนกันถูกรวมเป็นกลุ่ม ให้คะแนนครั้งเดียวได้ทั้งกลุ่ม'),
      d.questions.map(function (q) { return reviewCard(d, q); }), backTo);
  }

  function reviewCard(d, q) {
    var inputs = [];
    var rows = q.groups.map(function (g) {
      var inp = h('input', { type: 'number', min: 0, max: q.max, step: 'any', inputmode: 'decimal', class: 'points-input', 'aria-label': 'คะแนน' });
      inputs.push({ g: g, inp: inp });
      var set = function (v) { return function () { inp.value = v; }; };
      return h('div', { class: 'review-group' },
        h('div', { class: 'review-answer' },
          h('span', { class: 'answer-text', text: g.answerText || '(ไม่ได้ตอบ)' }),
          g.latin ? UI.badge('มีตัวอักษรละติน', 'warn') : null,
          h('span', { class: 'muted small', text: ' · ' + g.count + ' คน' })),
        h('div', { class: 'small muted', text: g.students.join(', ') }),
        h('div', { class: 'btn-row' },
          h('button', { class: 'btn btn-small', type: 'button', text: '✓ ถูก (' + q.max + ')', onclick: set(q.max) }),
          h('button', { class: 'btn btn-small', type: 'button', text: '✗ ผิด (0)', onclick: set(0) }),
          inp, h('span', { class: 'small muted', text: '/ ' + q.max })));
    });
    var err = h('div');
    var save = h('button', { class: 'btn btn-primary', type: 'button', text: 'บันทึกข้อนี้', onclick: function (ev) {
      UI.clear(err);
      var decisions = [];
      var bad = false;
      inputs.forEach(function (x) {
        if (x.inp.value === '') return;
        var v = Number(x.inp.value);
        if (!(v >= 0 && v <= q.max)) bad = true;
        decisions.push({ attemptIds: x.g.attemptIds, points: v });
      });
      if (bad) { err.appendChild(UI.alert('error', 'คะแนนต้องอยู่ระหว่าง 0 ถึง ' + q.max)); return; }
      if (!decisions.length) { err.appendChild(UI.alert('error', 'ยังไม่ได้ให้คะแนนกลุ่มใด')); return; }
      UI.busy(ev.currentTarget, RLP.api.call('score.review.save', { assignmentId: d.assignmentId, questionId: q.questionId, decisions: decisions })
        .then(function (r) {
          UI.toast('บันทึกแล้ว ' + (r && r.saved !== undefined ? r.saved + ' คน' : ''));
          renderReview([d.assignmentId]);
        }).catch(function (e) { err.appendChild(UI.alert('error', e.message)); }));
    } });
    return h('div', { class: 'card' },
      h('h2', { text: (TYPE[q.type] || q.type) + ' · เต็ม ' + q.max + ' คะแนน' }),
      h('p', { class: 'stem', text: q.stemText }),
      d.showKey && q.key ? h('p', { class: 'small' }, h('strong', { text: 'เฉลย: ' }), h('span', { text: keyText(q, q.key) })) : null,
      h('p', { class: 'hint', text: 'ให้คะแนนเฉพาะกลุ่มที่ตรวจแล้ว กลุ่มที่เว้นว่างจะยังรอตรวจ' }),
      rows, err, save);
  }

  /* ======================= #score-attempt/<id> ======================= */

  function renderAttempt(params) {
    var id = params[0] || '';
    UI.mount(UI.pageHeader('คะแนนรายคน'), UI.loading('กำลังโหลด…'));
    RLP.api.call('score.attempt', { attemptId: id }).then(drawAttempt).catch(function (err) {
      fail('คะแนนรายคน', err, back('#rounds', '‹ กลับรายการรอบสอบ'));
    });
  }

  function drawAttempt(d) {
    var s = d.summary;
    var head = h('div', { class: 'card' },
      h('dl', { class: 'kv' },
        h('dt', { text: 'นักเรียน' }), h('dd', null, h('span', { text: d.student.name + ' ' }), h('span', { class: 'mono', text: d.student.studentCode })),
        h('dt', { text: 'ครั้งที่' }), h('dd', { text: String(d.attemptNo) }),
        h('dt', { text: 'ส่งเมื่อ' }), h('dd', { text: d.submittedAt ? RLP.util.thaiDateTime(d.submittedAt) : '-' }),
        h('dt', { text: 'สถานะ' }), h('dd', null, RLP.rounds.studentBadge ? RLP.rounds.studentBadge(d.status) : d.status),
        h('dt', { text: 'คะแนนรวม' }), h('dd', null, s ? h('strong', { class: 'big-score', text: scoreText(s.points, s.max, s.percent) }) : '-',
          s && s.status !== 'AUTO' ? [' ', statusBadge(s.status)] : null)));

    var items = d.items.map(function (it) {
      var canEdit = d.canEdit && it.canAdjust;
      return h('div', { class: 'score-item' + (it.status === 'NEEDS_REVIEW' ? ' needs-review' : '') },
        h('div', { class: 'score-item-head' },
          h('strong', { text: 'ข้อ ' + it.no }), h('span', { class: 'small muted', text: ' ' + (TYPE[it.type] || it.type) + ' ' }),
          it.adjust ? UI.badge((ADJUST[it.adjust] || [it.adjust])[0], 'info') : statusBadge(it.status),
          h('span', { class: 'score-pts', text: (it.points === null ? '-' : it.points) + '/' + it.max }),
          canEdit ? h('button', { class: 'btn btn-small', type: 'button', text: 'แก้คะแนน', onclick: function () { adjust(d, it); } }) : null),
        h('div', { class: 'stem small', text: it.stemText }),
        h('div', { class: 'small' }, h('span', { class: 'muted', text: 'ตอบ: ' }), h('span', { class: 'answer-text', text: answerText(it, it.answer) || '(ไม่ได้ตอบ)' })),
        d.showKey && it.key ? h('div', { class: 'small' }, h('span', { class: 'muted', text: 'เฉลย: ' }), h('span', { text: keyText(it, it.key) })) : null);
    });

    var histCols = [
      { label: 'เวลา', class: 'small', get: function (x) { return RLP.util.thaiDateTime(x.at); } },
      { label: 'โดย', get: function (x) { return x.by || '-'; } },
      { label: 'ข้อ', get: function (x) { return x.no ? String(x.no) : 'รวม'; } },
      { label: 'จาก → เป็น', get: function (x) { return num(x.oldPoints) + ' → ' + num(x.newPoints); } },
      { label: 'รายการ', class: 'small', get: function (x) { return (ACTION[x.action] || x.action) + (x.reason ? ': ' + x.reason : ''); } }
    ];

    UI.mount(UI.pageHeader('คะแนนรายคน', d.student.name, [h('button', { class: 'btn', type: 'button', text: '🖨 พิมพ์', onclick: function () { window.print(); } })]),
      head,
      d.status === 'CANCELLED' ? UI.alert('warn', 'การสอบครั้งนี้ถูกยกเลิก ไม่นับคะแนน') : null,
      h('div', { class: 'card' }, h('h2', { text: 'คำตอบรายข้อ' }), items),
      h('details', { class: 'card' }, h('summary', { text: 'ประวัติการเปลี่ยนคะแนน (' + d.history.length + ')' }),
        UI.table(histCols, d.history.slice().reverse(), 'ไม่มีประวัติ')),
      back('#scores/' + encodeURIComponent(d.assignmentId), '‹ กลับหน้าคะแนนของรอบ'));
  }

  function adjust(d, it) {
    var inp = h('input', { type: 'number', min: 0, max: it.max, step: 'any', inputmode: 'decimal', value: it.points === null ? '' : String(it.points) });
    var reason = h('textarea', { rows: 2, maxlength: 300, placeholder: 'เหตุผล (บันทึกในประวัติ)' });
    var err = h('div', { class: 'field-error' });
    UI.modal('แก้คะแนนข้อ ' + it.no, [
      h('p', { class: 'small', text: 'คะแนนเดิม ' + num(it.points) + ' จากเต็ม ' + it.max + ' · คะแนนเดิมยังอยู่ในประวัติ' }),
      UI.field('คะแนนใหม่', inp), UI.field('เหตุผล', reason), err], [
      { text: 'ยกเลิก', kind: 'btn-ghost' },
      { text: 'บันทึก', kind: 'btn-primary', onClick: function (close) {
        var v = Number(inp.value), r = reason.value.trim();
        if (inp.value === '' || !(v >= 0 && v <= it.max)) { err.textContent = 'คะแนนต้องอยู่ระหว่าง 0 ถึง ' + it.max; return; }
        if (r.length < 3) { err.textContent = 'กรุณาระบุเหตุผลอย่างน้อย 3 ตัวอักษร'; return; }
        RLP.api.call('score.adjust', { attemptId: d.attemptId, questionId: it.questionId, points: v, reason: r }).then(function () {
          close();
          UI.toast('แก้คะแนนแล้ว');
          renderAttempt([d.attemptId]);
        }).catch(function (e) { err.textContent = e.message; });
      } }]);
  }

  RLP.scores = { answerText: answerText, keyText: keyText };
  RLP.router.add('scores', { render: renderRound, perm: 'grade', mode: 'read', staffOnly: true });
  RLP.router.add('score-review', { render: renderReview, perm: 'grade', mode: 'read', staffOnly: true });
  RLP.router.add('score-attempt', { render: renderAttempt, perm: 'grade', mode: 'read', staffOnly: true });
})();
