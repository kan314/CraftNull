/**
 * @file src/components/alliance/HandoffFlow.jsx
 * @description แผนภาพร้าน A ส่งงานย่อยให้ร้าน B แล้วรับกลับมาประกอบ (หน้า /alliance)
 * @access Public
 * @dependencies src/components/soon.css
 */
const STEPS = [
  ['ร้าน A', 'รับงานจากลูกค้า', 'มีเครื่องพิมพ์ 3D แต่ไม่มีเครื่องสแกนหรือ CNC'],
  ['ร้าน A → ร้าน B', 'ส่งเฉพาะงานย่อย', 'ร้าน B เห็นแค่โจทย์ของส่วนที่ตัวเองทำ'],
  ['ร้าน B', 'สแกนหรือกัด CNC', 'ส่งผลงานกลับผ่านระบบ'],
  ['ร้าน A', 'ประกอบแล้วส่งลูกค้า', 'ลูกค้าคุยกับร้านเดียวตลอดงาน'],
];

export default function HandoffFlow() {
  return (
    <div className="card sn-flow">
      <ol>{STEPS.map(([who, what, why]) => <li key={what}><span>{who}</span><strong>{what}</strong><p>{why}</p></li>)}</ol>
      <p className="sn-safe"><strong>Zero Raw File Access</strong> ร้าน B จะไม่ได้ไฟล์ต้นฉบับหรือข้อมูลติดต่อของลูกค้า</p>
    </div>
  );
}
