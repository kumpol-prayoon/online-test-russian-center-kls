/**
 * util.js — ฟังก์ชันช่วยที่ไม่แตะหน้าจอ: สุ่ม ID, อ่าน CSV/ข้อความที่วาง, รหัสนักเรียน, วันที่
 */
(function () {
  'use strict';
  var U = RLP.util = {};

  var ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789abcdefghjkmnpqrstuvwxyz';

  /** สุ่มข้อความด้วย crypto (ใช้เป็น DeviceID / requestId / idemKey) */
  U.randomId = function (len) {
    var bytes = new Uint8Array(len || 24);
    window.crypto.getRandomValues(bytes);
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += ALPHA.charAt(bytes[i] % ALPHA.length);
    return out;
  };

  /** แปลงเลขไทย ๐-๙ เป็น 0-9 */
  U.thaiDigits = function (s) {
    return String(s == null ? '' : s).replace(/[๐-๙]/g, function (d) { return String(d.charCodeAt(0) - 0x0E50); });
  };

  /**
   * รหัสนักเรียนแบบที่หน้าเว็บแสดงก่อนส่ง (Server ตรวจซ้ำเสมอ)
   * เก็บเป็น "ข้อความ" ตลอด — ห้ามแปลงเป็นตัวเลข เพราะ 0 นำหน้าจะหาย
   */
  U.studentCode = function (raw) {
    var s = U.thaiDigits(raw).trim();
    if (/^\d{4}$/.test(s)) return '0' + s;
    return s;
  };

  /* ---------------- CSV / ข้อความที่วางจาก Excel/Sheets ---------------- */

  /** เดาตัวคั่น: Tab (วางจาก Excel/Sheets) > ; > , */
  function detectDelimiter(text) {
    var first = text.split(/\r?\n/).slice(0, 5).join('\n');
    if (first.indexOf('\t') >= 0) return '\t';
    var semi = (first.match(/;/g) || []).length, comma = (first.match(/,/g) || []).length;
    return semi > comma ? ';' : ',';
  }

  /**
   * แยกข้อความเป็นตาราง (รองรับเครื่องหมายคำพูด "..." และขึ้นบรรทัดใหม่ในเซลล์)
   * ทุกค่าเป็นข้อความ (string) เสมอ
   */
  U.parseTable = function (text) {
    text = String(text || '').replace(/^﻿/, '');
    var d = detectDelimiter(text);
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (q) {
        if (ch === '"') {
          if (text.charAt(i + 1) === '"') { cell += '"'; i++; } else { q = false; }
        } else cell += ch;
      } else if (ch === '"' && cell === '') {
        q = true;
      } else if (ch === d) {
        row.push(cell); cell = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text.charAt(i + 1) === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows
      .map(function (r) { return r.map(function (c) { return c.trim(); }); })
      .filter(function (r) { return r.some(function (c) { return c !== ''; }); });
  };

  /**
   * แปลงตารางเป็นออบเจ็กต์ตามหัวคอลัมน์
   * @param {string[][]} table
   * @param {Object} headerMap { fieldName: ['ชื่อหัวคอลัมน์ที่ยอมรับ', ...] }
   * @return {{rows: Object[], missing: string[], unknown: string[]}}
   */
  U.mapRows = function (table, headerMap, required) {
    if (!table.length) return { rows: [], missing: required || [], unknown: [] };
    var norm = function (s) { return String(s).toLowerCase().replace(/[\s_.\-]/g, ''); };
    var head = table[0].map(norm);
    var idx = {}, unknown = [];
    Object.keys(headerMap).forEach(function (f) {
      var names = headerMap[f].map(norm);
      for (var i = 0; i < head.length; i++) if (names.indexOf(head[i]) >= 0) { idx[f] = i; break; }
    });
    table[0].forEach(function (h, i) {
      var known = Object.keys(idx).some(function (f) { return idx[f] === i; });
      if (!known && h) unknown.push(h);
    });
    var missing = (required || []).filter(function (f) { return idx[f] === undefined; });
    var rows = table.slice(1).map(function (r) {
      var o = {};
      Object.keys(idx).forEach(function (f) { o[f] = r[idx[f]] === undefined ? '' : String(r[idx[f]]); });
      return o;
    });
    return { rows: rows, missing: missing, unknown: unknown };
  };

  /**
   * อ่านไฟล์ข้อความ: ลอง UTF-8 ก่อน ถ้าอักษรเสีย (ไฟล์ CSV จาก Excel ภาษาไทยรุ่นเก่า) ลอง windows-874
   */
  U.readTextFile = function (file) {
    return file.arrayBuffer().then(function (buf) {
      var text = new TextDecoder('utf-8').decode(buf);
      if (text.indexOf('�') >= 0) {
        try { text = new TextDecoder('windows-874').decode(buf); } catch (e) { /* ใช้ UTF-8 */ }
      }
      return text;
    });
  };

  /** แบ่งอาร์เรย์เป็นชุดละ n */
  U.chunk = function (arr, n) {
    var out = [];
    for (var i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
    return out;
  };

  /** แสดงวันเวลาแบบไทย (พ.ศ.) จาก ISO ของ Server */
  U.thaiDateTime = function (iso) {
    if (!iso) return '-';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' });
  };

  U.thaiDate = function (s) {
    if (!s) return '-';
    var d = new Date(String(s).length === 10 ? s + 'T00:00:00+07:00' : s);
    if (isNaN(d.getTime())) return String(s);
    return d.toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium' });
  };

  /** ชื่อเต็ม */
  U.fullName = function (o) {
    return [o.prefix ? o.prefix + (o.firstName || '') : (o.firstName || ''), o.lastName || ''].join(' ').trim();
  };
})();
