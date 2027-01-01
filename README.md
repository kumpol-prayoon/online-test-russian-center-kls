# ระบบสอบออนไลน์ ภาษารัสเซีย — หน้าเว็บ (Frontend)

หน้าเว็บของ RLP Assessment System ศูนย์ฯ ภาษารัสเซีย โรงเรียนกมลาไสย
HTML/CSS/JavaScript ล้วน ไม่มี Build step โฮสต์บน GitHub Pages และเรียก Backend (Google Apps Script) ผ่าน `fetch`

> **Repo นี้เป็นสาธารณะ** ห้ามมีรหัสผ่าน ค่าลับ เฉลย ข้อมูลนักเรียนจริง หรือค่าจาก Script Properties
> ในไฟล์ใดๆ รวมถึงในประวัติ Commit — Backend อยู่ใน Repo ส่วนตัวแยกต่างหาก

## โครงสร้าง

```
index.html            หน้าเดียว (CSP: โหลดสคริปต์จากเว็บนี้เท่านั้น เรียก API ได้เฉพาะ Apps Script)
css/app.css           Mobile-first (iPad/โทรศัพท์) + รูปแบบพิมพ์ใบแจกรหัส
img/                  ไอคอนแท็บ (favicon) และรูปตอนส่งลิงก์ (share-preview) — อ้างถึงใน <head> ของ index.html
js/config.js          เวอร์ชัน + URL ของ Web App (test/prod)  ← แก้ไฟล์นี้เมื่อ Deploy
js/util.js            อ่าน CSV/ข้อความที่วาง, รหัสนักเรียน (เก็บเป็นข้อความเสมอ)
js/ui.js              สร้างหน้าจอแบบปลอดภัย (textContent เท่านั้น), Modal, Toast, ตาราง
js/session.js         Token (sessionStorage), DeviceID (localStorage), สิทธิ์สำหรับเมนู
js/api.js             เรียก API: POST text/plain, ลองใหม่อัตโนมัติ, จัดการ VERSION_MISMATCH/AUTH_*
js/router.js          เปลี่ยนหน้าด้วย #hash
js/pages/*.js         หน้าต่างๆ
templates/*.csv       แม่แบบนำเข้า (ข้อมูลสมมติ)
```

## หน้าที่มี (Phase 1)

| หน้า | ใคร |
|---|---|
| เข้าสู่ระบบ / ตั้งรหัสผ่านใหม่ (บังคับครั้งแรก) | ทุกคน |
| กลุ่มเรียน: รายชื่อ, นำเข้านักเรียน, รีเซ็ตรหัสผ่าน, ถอนออกจากกลุ่ม | ครู (เฉพาะกลุ่มที่สอน), Admin |
| ใบแจกรหัสผ่าน (พิมพ์แล้วตัดแจก) | ครู, Admin |
| ตัวชี้วัด: เพิ่ม/แก้/ปิดใช้, นำเข้าจากตาราง | ครู, Admin (หัวหน้ากลุ่มสาระดูได้) |
| ผู้ใช้และบทบาท, ปีการศึกษา/รายวิชา/ห้อง, ตั้งค่าระบบ, ประวัติการแก้ไข | Admin |

การซ่อนเมนูตามสิทธิ์เป็นแค่ความสะดวก **Server ตรวจสิทธิ์ทุกคำขอเสมอ**

## เปิดใช้ GitHub Pages (ครั้งแรก)

1. Repo → **Settings → Pages**
2. Source: **Deploy from a branch** → Branch: **`main`** / **`/ (root)`** → Save
   (ช่วงพัฒนา Phase 1–2 ใช้ `dev` และเปลี่ยนเป็น `main` เมื่อเปิดระบบจริง)
3. รอ 1–2 นาที จะได้ URL `https://kumpol-prayoon.github.io/online-test-russian-center-kls/`
4. เปิด URL นั้น (ระบบจริง) หรือต่อท้ายด้วย `?env=test` (ระบบทดสอบ) แล้วเข้าสู่ระบบด้วยบัญชี Admin

## สภาพแวดล้อม

- `js/config.js` → `API_URLS.test` = URL `/exec` ของ Test Deployment, `API_URLS.prod` = ของ Production (ระบบจริง)
- เลือกด้วย `?env=test` หรือ `?env=prod` (จำไว้ในแท็บนั้น) ถ้าไม่ใส่จะเป็นระบบจริง (prod)
- โหมด TEST มีแถบสีเหลืองด้านบนเตือนว่าไม่ใช่ข้อมูลจริง
- `CLIENT_VERSIONS.test` และ `.prod` ต้องตรงกับ `CONFIG.CLIENT_VERSION` ของ Backend ในระบบนั้น ถ้าไม่ตรง หน้าเว็บจะขึ้นแถบให้รีเฟรช

## กฎการแก้ไข

- **ห้าม push ขึ้น branch ที่ Pages ใช้อยู่ ระหว่างมีรอบสอบ Active**
- ห้ามใช้ `innerHTML` กับข้อมูลจาก Server หรือผู้ใช้ (ใช้ `RLP.ui.h` / `textContent`)
- ห้ามเพิ่มสคริปต์จากเว็บภายนอก (CSP จะบล็อก) และห้ามใช้สคริปต์ในบรรทัด (inline)
- รหัสนักเรียนเป็น "ข้อความ" เสมอ ห้ามแปลงเป็นตัวเลข (เลข 0 นำหน้าจะหาย)
- รหัสผ่านเริ่มต้นอยู่ในหน่วยความจำของหน้าใบแจกรหัสเท่านั้น ห้ามเก็บลง Storage หรือส่งไปที่อื่น
