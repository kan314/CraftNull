/**
 * @file src/components/UploadZone.jsx
 * @description กล่องลาก/เลือกไฟล์ 3D
 * @access Public
 * @dependencies src/lib/files.js, src/components/Icons.jsx
 *
 * Workflow: ลากไฟล์มาวาง → ตรวจนามสกุลและขนาด (files.js) → ฝากไฟล์ไว้ใน IndexedDB → ไปหน้า /quote
 * หน้า /quote หยิบไฟล์ออกมาวัดและคิดราคาต่อ
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ACCEPT_ATTR, checkModelFile, FileStore } from '../lib/files.js';
import { CubeIcon } from './Icons.jsx';

/* Drop or pick a model file, then hand it to the quote page through IndexedDB. */
export default function UploadZone({ shopCode }) {
  const navigate = useNavigate();
  const [state, setState] = useState({ cls: '', msg: 'ลากไฟล์โมเดลมาวางที่นี่' });

  const go = async file => {
    const err = checkModelFile(file);
    if (err) { setState({ cls: 'is-error', msg: err }); return; }
    setState({ cls: 'is-loading', msg: `กำลังเปิด ${file.name}` });
    await FileStore.put(file);
    navigate('/quote?from=upload' + (shopCode ? '&shop=' + shopCode : ''));
  };
  const over = e => { e.preventDefault(); setState(s => ({ ...s, drag: true })); };
  const leave = e => { e.preventDefault(); setState(s => ({ ...s, drag: false })); };

  return (
    <label className={`dropzone ${state.cls}${state.drag ? ' is-drag' : ''}`}
      onDragEnter={over} onDragOver={over} onDragLeave={leave}
      onDrop={e => { leave(e); e.dataTransfer.files[0] && go(e.dataTransfer.files[0]); }}>
      <span className="dz-icon"><CubeIcon size={26} width={1.6} /></span>
      <span className="dz-text"><strong data-dz-msg>{state.msg}</strong><span>.STL .3MF .OBJ .STEP ไม่เกิน 50 MB ไม่ต้องสมัครก่อน</span></span>
      <span className="btn btn-primary">เลือกไฟล์</span>
      <input type="file" accept={ACCEPT_ATTR} aria-label="เลือกไฟล์โมเดล 3 มิติ" onChange={e => e.target.files[0] && go(e.target.files[0])} />
    </label>
  );
}
// พื้นที่ลากวางหรือเลือกไฟล์ 3D บนหน้าแรกและหน้าประเมินราคา
