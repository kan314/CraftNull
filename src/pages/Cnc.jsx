/**
 * @file src/pages/Cnc.jsx
 * @description หน้า /cnc แนะนำบริการ CNC (เร็วๆ นี้) + ฟอร์มลงชื่อ
 * @access Public
 * @dependencies src/components/cnc/CncShowcase.jsx
 */
import CncShowcase from '../components/cnc/CncShowcase.jsx';

export default function Cnc() {
  return <main className="wrap sn-page"><CncShowcase /></main>;
}
