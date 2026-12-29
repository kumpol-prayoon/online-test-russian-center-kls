/**
 * config.js — ค่าตั้งค่าหน้าเว็บ (ไฟล์นี้อยู่ใน Repo สาธารณะ: ห้ามมีรหัสผ่าน ค่าลับ หรือข้อมูลนักเรียน)
 *
 * - CLIENT_VERSIONS ต้องตรงกับ CONFIG.CLIENT_VERSION ใน 00_Config.gs ของ Backend ในสภาพแวดล้อมนั้น
 *   แยกค่า test/prod เพราะเว็บชุดเดียวใช้ทั้งสองระบบ: ติดตั้ง Backend ที่ TEST ก่อน แล้วจึงเปลี่ยน prod ตอนติดตั้งระบบจริง
 * - API_URLS คือ URL /exec ของ Web App (เป็นที่อยู่สาธารณะ ไม่ใช่ความลับ)
 *   test = Test Deployment (Spreadsheet สำเนา) / prod = Production (ระบบจริง)
 * - เลือกสภาพแวดล้อมด้วย ?env=test หรือ ?env=prod ต่อท้าย URL (จำไว้ในแท็บนั้น)
 *   ไม่ใส่ ?env = ระบบจริง (prod) — หน้าทดสอบต้องเปิดด้วย ?env=test และมีแถบเหลือง TEST
 */
window.RLP = window.RLP || {};
RLP.config = Object.freeze({
  CLIENT_VERSIONS: Object.freeze({ test: '1.8.0', prod: '1.7.0' }),
  API_URLS: Object.freeze({
    test: 'https://script.google.com/macros/s/AKfycbydOG4hwn92KJGz-YAu19-e1JKLpNRUzJ6UDXEVDe4RostHxILvbCFrbFNfuTPgo1Ys/exec',
    prod: 'https://script.google.com/macros/s/AKfycbw_hfPYFoBeHD2nd965acfIjii4-kdXZogyD3sXqMKDKFgx2s343PYB2h0SDtdW-I5x/exec'
  }),
  REQUEST_TIMEOUT_MS: 45000,     // Apps Script ตอบช้าได้ถึงหลายวินาที
  MAX_IMPORT_ROWS_PER_CALL: 50,  // ตรงกับ CONFIG.MAX_BATCH_USERS ของ Backend
  SCHOOL_NAME_FALLBACK: 'โรงเรียนกมลาไสย'
});
