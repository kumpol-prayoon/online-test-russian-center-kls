/**
 * csv.js — สร้างไฟล์ CSV ในเครื่องของผู้ใช้ (Prompt 10)
 *
 * - UTF-8 with BOM เพื่อให้ Excel แสดงภาษาไทย/รัสเซียถูกต้อง
 * - กัน CSV Injection: ข้อความที่ขึ้นต้นด้วย = + - @ Tab CR ใส่ ' นำหน้า (Excel จะไม่ตีความเป็นสูตร)
 * - คอลัมน์รหัสนักเรียน (textCols) ที่เป็นตัวเลขล้วน เขียนเป็น ="01234" เพื่อไม่ให้ Excel ตัด 0 นำหน้า (D3)
 *   ค่านี้ระบบสร้างเองจากตัวเลขล้วนเท่านั้น ไม่ใช่ข้อความที่ผู้ใช้พิมพ์
 * - ไม่ส่งไฟล์ไปที่ใด ไม่เก็บไว้ใน Drive (D2)
 */
(function () {
  'use strict';
  var C = RLP.csv = {};

  /** ค่า 1 ช่อง (กัน Injection + ใส่เครื่องหมายคำพูดเมื่อจำเป็น) */
  C.cell = function (v) {
    var s = v === null || v === undefined ? '' : String(v);
    if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  };

  /** รหัสที่เป็นตัวเลขล้วน → ="01234" (ข้อความอื่นใช้กติกาปกติ) */
  C.textCell = function (v) {
    var s = v === null || v === undefined ? '' : String(v);
    if (/^\d+$/.test(s)) return '"=""' + s + '"""';
    return C.cell(s);
  };

  /** ข้อความ CSV ทั้งไฟล์ (ไม่รวม BOM) */
  C.build = function (columns, rows, summaryRows, textCols) {
    var tc = {};
    (textCols || []).forEach(function (i) { tc[i] = true; });
    var line = function (r, isData) {
      return r.map(function (v, i) { return isData && tc[i] ? C.textCell(v) : C.cell(v); }).join(',');
    };
    var lines = [line(columns, false)].concat(rows.map(function (r) { return line(r, true); }));
    if (summaryRows && summaryRows.length) {
      lines.push('');
      summaryRows.forEach(function (r) { lines.push(line(r, false)); });
    }
    return lines.join('\r\n') + '\r\n';
  };

  /** ดาวน์โหลดไฟล์ (ชื่อไฟล์ควรเป็นอักษรอังกฤษ/ตัวเลข — บางเบราว์เซอร์ไม่รับชื่อไทยจาก Blob) */
  C.download = function (filename, columns, rows, summaryRows, textCols) {
    var blob = new Blob(['\uFEFF' + C.build(columns, rows, summaryRows, textCols)], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = RLP.ui.h('a', { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  };
})();
