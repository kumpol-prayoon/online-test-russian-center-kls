/**
 * config.js — ค่าตั้งค่าหน้าเว็บ (ไฟล์นี้อยู่ใน Repo สาธารณะ: ห้ามมีรหัสผ่าน ค่าลับ หรือข้อมูลนักเรียน)
 *
 * - CLIENT_VERSION ต้องตรงกับ CONFIG.CLIENT_VERSION ใน 00_Config.gs ของ Backend
 * - API_URLS คือ URL /exec ของ Web App (เป็นที่อยู่สาธารณะ ไม่ใช่ความลับ)
 *   test = Test Deployment (Spreadsheet สำเนา) / prod = Production (ยังไม่มี ปล่อยว่าง)
 * - เลือกสภาพแวดล้อมด้วย ?env=test หรือ ?env=prod ต่อท้าย URL (จำไว้ในแท็บนั้น)
 *   ถ้า prod ยังว่าง ระบบใช้ test เสมอ
 */
window.RLP = window.RLP || {};
RLP.config = Object.freeze({
  CLIENT_VERSION: '1.6.0',
  API_URLS: Object.freeze({
    test: 'https://script.google.com/macros/s/AKfycbydOG4hwn92KJGz-YAu19-e1JKLpNRUzJ6UDXEVDe4RostHxILvbCFrbFNfuTPgo1Ys/exec',
    prod: ''
  }),
  REQUEST_TIMEOUT_MS: 45000,     // Apps Script ตอบช้าได้ถึงหลายวินาที
  MAX_IMPORT_ROWS_PER_CALL: 50,  // ตรงกับ CONFIG.MAX_BATCH_USERS ของ Backend
  SCHOOL_NAME_FALLBACK: 'โรงเรียนกมลาไสย'
});
