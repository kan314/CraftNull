/**
 * @file src/components/alliance/AllianceTeaser.jsx
 * @description การ์ดแนะนำเครือข่ายพันธมิตร (เร็วๆ นี้) ในหน้าสำหรับร้านพิมพ์ /sell → พาไป /alliance
 * @access Public
 * @dependencies src/pages/Alliance.jsx (ฟอร์มแจ้งความสนใจ POST /api/alliance/interest)
 */
import { Link } from 'react-router-dom';

export default function AllianceTeaser() {
  return (
    <section className="section ally-sec" aria-labelledby="ally-h">
      <div className="wrap">
        <div className="ally-card">
          <div>
            <h2 id="ally-h">เครือข่ายพันธมิตร &amp; ส่งต่อรับงานข้ามร้าน (เร็วๆ นี้)</h2>
            <p>ร้านคุณไม่มีเครื่องสแกน 3D หรือเครื่อง CNC? เตรียมพบกับระบบส่งต่อชิ้นส่วนย่อยให้ร้านพาร์ทเนอร์ในเครือข่ายช่วยผลิตและรับไฟล์/ชิ้นงานกลับมาประกอบได้อย่างปลอดภัย</p>
          </div>
          <Link className="btn btn-secondary" to="/alliance">ดูรายละเอียดเครือข่ายพันธมิตร [เร็วๆ นี้] →</Link>
        </div>
      </div>
    </section>
  );
}
