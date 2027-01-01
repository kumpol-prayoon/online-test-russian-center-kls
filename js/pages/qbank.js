/**
 * qbank.js — คลังข้อสอบ (#qbank หรือ #qbank/<subjectId>)
 * - ค้นหา/กรอง, เลือกหลายข้อแล้วเปลี่ยนสถานะ/คัดลอกไปวิชาอื่น, ดูตัวอย่าง, ประวัติ Version, ส่งออก CSV
 * - รายการนี้ไม่มีเฉลย (Server ไม่ส่งมา) — เฉลยส่งมาเฉพาะในหน้าแก้ไขสำหรับผู้มีสิทธิ์ answerKey.view
 * - ไม่มีการลบข้อสอบ: "เลิกใช้" แทน และต้องระบุเหตุผล (บันทึก AuditLog)
 */
(function () {
  'use strict';
  var UI = RLP.ui, h = UI.h, U = RLP.util, Q = RLP.qtypes;

  var PAGE_SIZE = 50;

  /** ตัวกรองล่าสุดของแต่ละวิชา (อยู่ในหน่วยความจำของแท็บนี้เท่านั้น) */
  function filtersFor(subjectId) {
    RLP.state.qbankFilters = RLP.state.qbankFilters || {};
    if (!RLP.state.qbankFilters[subjectId]) RLP.state.qbankFilters[subjectId] = { page: 1 };
    return RLP.state.qbankFilters[subjectId];
  }

  function render(params) {
    UI.mount(UI.pageHeader('คลังข้อสอบ'), UI.loading());
    RLP.api.call('admin.subjects.list', {}).then(function (d) {
      var subjects = d.items.filter(function (s) { return s.status === 'ACTIVE'; });
      if (!subjects.length) {
        UI.mount(UI.pageHeader('คลังข้อสอบ'), UI.alert('info', 'ยังไม่มีรายวิชา ผู้ดูแลระบบต้องเพิ่มรายวิชาก่อน'));
        return;
      }
      var subjectId = params[0] && subjects.some(function (s) { return s.subjectId === params[0]; }) ? params[0] :
        (RLP.state.qbankSubject && subjects.some(function (s) { return s.subjectId === RLP.state.qbankSubject; }) ?
          RLP.state.qbankSubject : subjects[0].subjectId);
      RLP.state.qbankSubject = subjectId;
      var sel = UI.select('subjectId', subjects.map(function (s) { return { value: s.subjectId, label: s.subjectCode + ' ' + s.nameTH }; }), subjectId);
      sel.addEventListener('change', function () { RLP.router.go('qbank/' + sel.value); });
      var body = h('div', null, UI.loading());
      var flash = RLP.router.takeFlash();
      UI.mount(UI.pageHeader('คลังข้อสอบ', 'คลังใช้ร่วมกันระหว่างครูที่สอนรายวิชาเดียวกันในภาคเรียนปัจจุบัน'),
        flash ? UI.alert('ok', flash) : null,
        h('div', { class: 'card' }, UI.field('รายวิชา', sel)), body);
      loadList(subjectId, subjects, body);
    }).catch(function (err) { UI.mount(UI.pageHeader('คลังข้อสอบ'), UI.errorBox(err)); });
  }

  function loadList(subjectId, subjects, body) {
    var f = filtersFor(subjectId);
    var payload = { subjectId: subjectId, page: f.page || 1, pageSize: PAGE_SIZE };
    ['q', 'type', 'skill', 'bloom', 'status', 'usage', 'unit', 'lesson', 'objectiveId'].forEach(function (k) {
      if (f[k]) payload[k] = f[k];
    });
    if (f.difficulty) payload.difficulty = Number(f.difficulty);
    UI.clear(body).appendChild(UI.loading());
    RLP.api.call('qbank.list', payload).then(function (d) {
      UI.clear(body);
      drawList(d, f, subjects, body, function () { loadList(subjectId, subjects, body); });
    }).catch(function (err) {
      UI.clear(body);
      body.appendChild(UI.errorBox(err));
      if (err.code === 'FORBIDDEN') body.appendChild(UI.alert('info', 'ครูดูคลังได้เฉพาะรายวิชาที่ตนสอนในภาคเรียนปัจจุบัน'));
    });
  }

  function drawList(d, f, subjects, body, reload) {
    var sid = d.subject.subjectId;
    var selected = {};

    /* ---------- ตัวกรอง ---------- */
    var sel = function (key, list, emptyLabel) {
      var s = UI.select(key, [{ value: '', label: emptyLabel }].concat(list.map(function (x) {
        return Array.isArray(x) ? { value: x[0], label: x[1] } : { value: x, label: x };
      })), f[key] || '');
      s.setAttribute('aria-label', emptyLabel);
      s.addEventListener('change', function () { f[key] = s.value; f.page = 1; reload(); });
      return s;
    };
    var search = h('input', { type: 'search', placeholder: 'ค้นหาโจทย์ / รหัสข้อ', value: f.q || '', maxlength: 100,
      'data-cyr': '1', 'aria-label': 'ค้นหา' });
    var doSearch = function () { f.q = search.value.trim(); f.page = 1; reload(); };
    search.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } });
    var filters = h('div', { class: 'filters' },
      search, h('button', { class: 'btn', type: 'button', text: 'ค้นหา', onclick: doSearch }),
      sel('type', Q.TYPES.map(function (t) { return [t.value, t.short]; }), 'ทุกประเภท'),
      sel('status', Q.STATUSES.map(function (s) { return [s[0], s[1]]; }), 'ร่าง + พร้อมใช้'),
      sel('skill', Q.SKILLS, 'ทุกทักษะ'),
      sel('difficulty', [['1', 'ยาก 1'], ['2', 'ยาก 2'], ['3', 'ยาก 3'], ['4', 'ยาก 4'], ['5', 'ยาก 5']], 'ทุกระดับความยาก'),
      sel('bloom', Q.BLOOMS, 'ทุกระดับ Bloom'),
      sel('usage', Q.USAGES, 'ทุกการใช้งาน'),
      d.facets.units.length ? sel('unit', d.facets.units, 'ทุกหน่วย') : null,
      d.facets.lessons.length ? sel('lesson', d.facets.lessons, 'ทุกบท') : null,
      d.objectives.length ? sel('objectiveId', d.objectives.map(function (o) { return [o.objectiveId, o.code]; }), 'ทุกตัวชี้วัด') : null,
      h('button', { class: 'btn btn-ghost', type: 'button', text: 'ล้างตัวกรอง', onclick: function () {
        Object.keys(f).forEach(function (k) { delete f[k]; }); f.page = 1; reload();
      } }));

    /* ---------- ปุ่มหลัก ---------- */
    var actions = [];
    if (d.canEdit) {
      actions.push(h('a', { class: 'btn btn-primary', href: '#question/new/' + encodeURIComponent(sid), text: '+ เพิ่มข้อสอบ' }));
      if (RLP.session.supports('1.8.0')) actions.push(h('a', { class: 'btn btn-primary', href: '#passage/new/' + encodeURIComponent(sid), text: '+ เพิ่มบทความ' }));
      actions.push(h('a', { class: 'btn', href: '#qbank-import/' + encodeURIComponent(sid), text: 'นำเข้าจากไฟล์' }));
    }
    if (RLP.session.supports('1.8.0')) actions.push(h('a', { class: 'btn', href: '#passages/' + encodeURIComponent(sid), text: 'บทความทั้งหมด' }));
    actions.push(h('button', { class: 'btn', type: 'button', text: 'ส่งออก CSV', onclick: function () { openExport(d, f); } }));

    /* ---------- เลือกหลายข้อ ---------- */
    var bulkInfo = h('span', { class: 'muted', text: 'ยังไม่ได้เลือก' });
    var bulkBtns = [];
    var bulkBar = null;
    var selCount = function () { return Object.keys(selected).length; };
    var updateBulk = function () {
      var n = selCount();
      bulkInfo.textContent = n ? 'เลือก ' + n + ' ข้อ' : 'ยังไม่ได้เลือก';
      bulkBtns.forEach(function (b) { b.disabled = !n; });
    };
    if (d.canEdit) {
      bulkBtns = [
        h('button', { class: 'btn btn-small', type: 'button', text: 'ตั้งเป็นพร้อมใช้', onclick: function () { setStatus(Object.keys(selected), 'READY', reload); } }),
        h('button', { class: 'btn btn-small', type: 'button', text: 'ตั้งเป็นร่าง', onclick: function () { setStatus(Object.keys(selected), 'DRAFT', reload); } }),
        h('button', { class: 'btn btn-small', type: 'button', text: 'เลิกใช้', onclick: function () { setStatus(Object.keys(selected), 'RETIRED', reload); } })
      ];
      if (d.canViewKey) bulkBtns.push(h('button', { class: 'btn btn-small', type: 'button', text: 'คัดลอก…',
        onclick: function () { openCopy(Object.keys(selected), sid, subjects, reload); } }));
      bulkBar = h('div', { class: 'bulk-bar' }, bulkInfo, bulkBtns);
    }

    /* ---------- ตาราง ---------- */
    var cols = [];
    if (d.canEdit) {
      var all = h('input', { type: 'checkbox', 'aria-label': 'เลือกทั้งหมดในหน้านี้' });
      all.addEventListener('change', function () {
        body.querySelectorAll('input[data-qid]').forEach(function (cb) {
          cb.checked = all.checked;
          if (all.checked) selected[cb.getAttribute('data-qid')] = true; else delete selected[cb.getAttribute('data-qid')];
        });
        updateBulk();
      });
      cols.push({ label: '', class: 'w-check', get: function (q) {
        var cb = h('input', { type: 'checkbox', 'data-qid': q.questionId, 'aria-label': 'เลือก ' + q.questionId });
        cb.addEventListener('change', function () {
          if (cb.checked) selected[q.questionId] = true; else delete selected[q.questionId];
          updateBulk();
        });
        return cb;
      } });
    }
    cols.push(
      { label: 'โจทย์', get: function (q) {
        return h('div', { class: 'qb-stem' }, h('div', { lang: 'ru', text: q.stemText || '(ไม่มีโจทย์)' }),
          q.passageId ? h('div', { class: 'small' }, '📖 ', h('a', { href: '#passage/' + encodeURIComponent(q.passageId), lang: 'ru', text: q.passageTitle || 'บทความ' })) : null,
          h('div', { class: 'small muted mono', text: q.questionId + ' · v' + q.version }));
      } },
      { label: 'ประเภท', get: function (q) { return Q.typeLabel(q.type, true); } },
      { label: 'หน่วย/บท', get: function (q) { return [q.unit, q.lesson].filter(function (x) { return x; }).join(' / ') || '-'; } },
      { label: 'ทักษะ', get: function (q) { return Q.label(Q.SKILLS, q.skill); } },
      { label: 'ยาก', get: function (q) { return String(q.difficulty || '-'); } },
      { label: 'คะแนน', get: function (q) { return String(q.defaultScore); } },
      { label: 'สถานะ', get: function (q) {
        return h('span', null, Q.statusBadge(q.status), q.usage === 'FORMAL' ? [' ', UI.badge('ทางการ', 'info')] : null);
      } },
      { label: 'ใช้สอบ', get: function (q) {
        return q.exposureWarn ? h('span', { class: 'badge badge-warn', title: 'ใช้สอบแล้วหลายครั้ง ข้อสอบอาจรั่ว',
          text: '⚠ ' + q.exposureCount + ' ครั้ง' }) : String(q.exposureCount || 0);
      } },
      { label: '', get: function (q) { return rowActions(q, d, subjects, reload); } });

    var pages = Math.max(1, Math.ceil(d.total / d.pageSize));
    var pager = pages > 1 ? h('div', { class: 'pager' },
      h('button', { class: 'btn btn-small', type: 'button', text: '‹ ก่อนหน้า', disabled: d.page <= 1,
        onclick: function () { f.page = d.page - 1; reload(); } }),
      h('span', { text: 'หน้า ' + d.page + ' / ' + pages }),
      h('button', { class: 'btn btn-small', type: 'button', text: 'ถัดไป ›', disabled: d.page >= pages,
        onclick: function () { f.page = d.page + 1; reload(); } })) : null;

    var c = d.counts;
    UI.append(body, [
      h('div', { class: 'card' },
        UI.pageHeader(d.subject.subjectCode + ' ' + d.subject.nameTH,
          'ร่าง ' + c.DRAFT + ' · พร้อมใช้ ' + c.READY + ' · เลิกใช้ ' + c.RETIRED + ' · ตรงกับตัวกรอง ' + d.total + ' ข้อ', actions),
        filters),
      h('div', { class: 'card' },
        bulkBar,
        UI.table(cols, d.items, f.q || f.type || f.status ? 'ไม่พบข้อสอบที่ตรงกับตัวกรอง' :
          (d.canEdit ? 'ยังไม่มีข้อสอบในวิชานี้ — กด "+ เพิ่มข้อสอบ" หรือ "นำเข้าจากไฟล์"' : 'ยังไม่มีข้อสอบในวิชานี้')),
        pager)]);
    if (cols[0] && cols[0].class === 'w-check') {
      var th = body.querySelector('thead th.w-check');
      if (th) th.appendChild(all);
    }
    updateBulk();
  }

  /** ปุ่มของแต่ละแถว */
  function rowActions(q, d, subjects, reload) {
    var btns = [
      h('button', { class: 'btn btn-small', type: 'button', text: 'ตัวอย่าง', onclick: function () { RLP.qbankPreview.open(q.questionId, null, d.canViewKey); } }),
      h('a', { class: 'btn btn-small btn-ghost', href: '#question/' + encodeURIComponent(q.questionId),
        text: d.canEdit && d.canViewKey && q.status !== 'RETIRED' ? 'แก้ไข' : 'เปิด' }),
      h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: 'ประวัติ', onclick: function () { openVersions(q, d.canViewKey); } })
    ];
    if (d.canEdit && q.status === 'RETIRED') {
      btns.push(h('button', { class: 'btn btn-small btn-ghost', type: 'button', text: 'นำกลับมาเป็นร่าง',
        onclick: function () { setStatus([q.questionId], 'DRAFT', reload, true); } }));
    }
    return h('span', { class: 'row-actions' }, btns);
  }

  /* ============================ เปลี่ยนสถานะ ============================ */

  function setStatus(ids, status, reload, fromRetired) {
    if (!ids.length) return;
    var go = function (reason) {
      var p = { questionIds: ids, status: status };
      if (reason) p.reason = reason;
      return RLP.api.call('qbank.setStatus', p).then(function (r) {
        UI.toast('เปลี่ยนสถานะแล้ว ' + r.changed + ' ข้อ' + (r.unchanged ? ' (ไม่เปลี่ยน ' + r.unchanged + ' ข้อ เพราะสถานะเดิมอยู่แล้ว)' : ''));
        reload();
      }).catch(function (err) {
        if (err.code === 'VALIDATION_ERROR' && err.fields && err.fields.reason) {
          // บางข้อเดิมเลิกใช้อยู่ → Server ขอเหตุผล
          return UI.askReason('ระบุเหตุผล', 'มีข้อที่เลิกใช้อยู่ การนำกลับมาต้องระบุเหตุผล').then(function (r2) { if (r2) return go(r2); });
        }
        UI.toast(err.message, 'error');
      });
    };
    if (status === 'RETIRED' || fromRetired) {
      UI.askReason(status === 'RETIRED' ? 'เลิกใช้ข้อสอบ ' + ids.length + ' ข้อ' : 'นำข้อสอบกลับมาใช้',
        status === 'RETIRED' ? 'ข้อที่เลิกใช้จะไม่แสดงในคลังตามปกติ ไม่ถูกลบ และผลสอบเดิมยังอยู่ครบ' : 'ข้อจะกลับเป็นสถานะร่าง',
        'ยืนยัน').then(function (reason) { if (reason) go(reason); });
    } else {
      go(null);
    }
  }

  /* ============================ คัดลอก ============================ */

  function openCopy(ids, sid, subjects, reload) {
    var target = UI.select('targetSubjectId', subjects.map(function (s) {
      return { value: s.subjectId, label: s.subjectCode + ' ' + s.nameTH + (s.subjectId === sid ? ' (วิชาเดิม)' : '') };
    }), sid);
    var err = h('div');
    var idem = RLP.api.newIdemKey();
    UI.modal('คัดลอกข้อสอบ ' + ids.length + ' ข้อ', [
      h('p', { text: 'สร้างข้อใหม่พร้อมเฉลย สถานะ "ร่าง" ข้อเดิมไม่เปลี่ยน ใช้เมื่อรหัสวิชาเปลี่ยนในปีการศึกษาใหม่' }),
      UI.field('คัดลอกไปที่รายวิชา', target, 'ต้องเป็นวิชาที่คุณสอนในภาคเรียนปัจจุบัน — ถ้าวิชาต่างกัน ต้องเลือกตัวชี้วัดใหม่'),
      err
    ], [
      { text: 'ยกเลิก', kind: 'btn-ghost' },
      { text: 'คัดลอก', kind: 'btn-primary', onClick: function (close) {
        UI.clear(err);
        RLP.api.call('qbank.copy', { questionIds: ids, targetSubjectId: target.value }, { idemKey: idem }).then(function (r) {
          close();
          UI.toast('คัดลอกแล้ว ' + r.created.length + ' ข้อ (สถานะร่าง)');
          if (r.targetSubjectId !== sid) RLP.router.go('qbank/' + r.targetSubjectId); else reload();
        }).catch(function (e) { err.appendChild(UI.errorBox(e)); });
      } }
    ]);
  }

  /* ============================ ประวัติ Version ============================ */

  function openVersions(q, canViewKey) {
    var box = h('div', null, UI.loading());
    UI.modal('ประวัติ Version · ' + q.questionId, box, [{ text: 'ปิด', kind: 'btn-primary' }]);
    RLP.api.call('qbank.versions', { questionId: q.questionId }).then(function (d) {
      UI.clear(box);
      box.appendChild(h('p', { class: 'muted', text: 'ทุกครั้งที่บันทึกจะเกิด Version ใหม่ Version เดิมไม่ถูกแก้ทับ' }));
      box.appendChild(UI.table([
        { label: 'Version', get: function (v) { return 'v' + v.version + (v.version === d.currentVersion ? ' (ปัจจุบัน)' : ''); } },
        { label: 'เมื่อ', get: function (v) { return U.thaiDateTime(v.createdAt); } },
        { label: 'โดย', get: function (v) { return v.createdByName || v.createdBy; } },
        { label: 'บันทึก', get: function (v) { return v.changeNote || '-'; } },
        { label: '', get: function (v) {
          return h('button', { class: 'btn btn-small', type: 'button', text: 'ดู',
            onclick: function () { RLP.qbankPreview.open(q.questionId, v.version, canViewKey); } });
        } }
      ], d.items));
    }).catch(function (err) { UI.clear(box); box.appendChild(UI.errorBox(err)); });
  }

  /* ============================ ตัวอย่าง + ทดลองทำ ============================ */

  RLP.qbankPreview = {
    /**
     * เปิดหน้าต่างตัวอย่างแบบนักเรียน (ข้อมูลจาก Server ผ่านฟังก์ชันตัดเฉลยตัวเดียวกับหน้าสอบ)
     * @param {string} questionId
     * @param {number=} version ไม่ระบุ = ปัจจุบัน
     * @param {boolean} canTry มีสิทธิ์ดูเฉลย → ทดลองตอบแล้วให้ Server ตรวจได้
     */
    open: function (questionId, version, canTry) {
      var box = h('div', null, UI.loading());
      var p = { questionId: questionId };
      if (version) p.version = version;
      var resultBox = h('div', { 'aria-live': 'polite' });
      var rendered = null;
      var buttons = [{ text: 'ปิด', kind: 'btn-ghost' }];
      if (canTry) buttons.push({ text: 'ตรวจคำตอบที่ลองทำ', kind: 'btn-primary', onClick: function () {
        if (!rendered) return;
        UI.clear(resultBox).appendChild(UI.loading('กำลังตรวจ…'));
        var tp = { questionId: questionId, tryAnswer: rendered.getAnswer() };
        if (version) tp.version = version;
        RLP.api.call('qbank.preview', tp).then(function (r) {
          UI.clear(resultBox).appendChild(Q.resultBox(r.result));
        }).catch(function (err) { UI.clear(resultBox).appendChild(UI.errorBox(err)); });
      } });
      UI.modal('ตัวอย่างแบบนักเรียน' + (version ? ' · v' + version : ''), box, buttons);
      RLP.api.call('qbank.preview', p).then(function (d) {
        UI.clear(box);
        rendered = Q.render(d.view);
        UI.append(box, [
          h('div', { class: 'page-head' }, h('span', { class: 'muted', text: Q.typeLabel(d.view.type) + ' · v' + d.version }),
            h('span', { class: 'muted', text: d.view.score + ' คะแนน' })),
          d.passage ? RLP.passage.box(d.passage, 'อ่านบทความแล้วตอบคำถาม') : null,
          h('div', { class: 'q-preview' }, rendered.el),
          h('div', { class: 'actions' }, RLP.cyr.toggleButton()),
          canTry ? h('p', { class: 'hint', text: 'ลองตอบแล้วกด "ตรวจคำตอบที่ลองทำ" — ไม่บันทึกเป็นผลสอบ' }) : null,
          resultBox]);
      }).catch(function (err) { UI.clear(box); box.appendChild(UI.errorBox(err)); });
    }
  };

  /* ============================ ส่งออก CSV ============================ */

  /** กัน CSV Injection: เซลล์ที่ขึ้นต้นด้วย = + - @ Tab CR ใส่ ' นำหน้า (Excel จะไม่ตีความเป็นสูตร) */
  function csvCell(v) {
    var s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  RLP.qbankCsvCell = csvCell;

  function downloadCsv(filename, columns, rows) {
    var lines = [columns.map(csvCell).join(',')].concat(rows.map(function (r) { return r.map(csvCell).join(','); }));
    var blob = new Blob(['﻿' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = h('a', { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  function openExport(d, f) {
    var withKeys = d.canViewKey ? h('input', { type: 'checkbox' }) : null;
    var err = h('div');
    UI.modal('ส่งออกคลังข้อสอบเป็น CSV', [
      h('p', { text: 'ส่งออกข้อที่ตรงกับตัวกรองปัจจุบัน (' + d.total + ' ข้อ) ในรูปแบบเดียวกับไฟล์นำเข้า' }),
      withKeys ? h('label', { class: 'check' }, withKeys, 'รวมเฉลย') : h('p', { class: 'muted', text: 'ไฟล์ไม่มีเฉลย (คุณไม่มีสิทธิ์ดูเฉลยของวิชานี้)' }),
      withKeys ? UI.alert('warn', 'ไฟล์ที่มีเฉลยเป็นความลับ: ห้ามส่งต่อ ห้ามอัปโหลดขึ้นที่สาธารณะ — ระบบบันทึกการส่งออกทุกครั้ง') : null,
      err
    ], [
      { text: 'ยกเลิก', kind: 'btn-ghost' },
      { text: 'ดาวน์โหลด', kind: 'btn-primary', onClick: function (close) {
        UI.clear(err).appendChild(UI.loading('กำลังเตรียมไฟล์…'));
        var p = { subjectId: d.subject.subjectId, includeKeys: !!(withKeys && withKeys.checked) };
        ['q', 'type', 'skill', 'bloom', 'status', 'usage', 'unit', 'lesson', 'objectiveId'].forEach(function (k) { if (f[k]) p[k] = f[k]; });
        if (f.difficulty) p.difficulty = Number(f.difficulty);
        RLP.api.call('qbank.export', p).then(function (r) {
          var stamp = new Date().toISOString().slice(0, 10);
          // ชื่อไฟล์ใช้อักษรอังกฤษ/ตัวเลขเท่านั้น (บางเบราว์เซอร์ไม่รับชื่อไฟล์ภาษาไทยจาก Blob)
          var code = String(r.subject.subjectCode || '').replace(/[^A-Za-z0-9_-]/g, '') || 'subject';
          downloadCsv('qbank_' + code + (r.includeKeys ? '_with_keys' : '') + '_' + stamp + '.csv', r.columns, r.rows);
          close();
          UI.toast('ส่งออกแล้ว ' + r.rowCount + ' ข้อ');
        }).catch(function (e) { UI.clear(err).appendChild(UI.errorBox(e)); });
      } }
    ]);
  }

  RLP.router.add('qbank', { render: render, staffOnly: true, perm: 'qbank.view', mode: 'read' });
})();
