/**
 * @file src/components/dashboard/OrderDialogs.jsx
 * @description หน้าต่างของคิวงาน: ยืนยันเริ่มพิมพ์ (เลือกเครื่อง), ส่งของ (ใบปะหน้า/กรอกเลขพัสดุ), AI ตรวจคุณภาพ และบันทึกงานพิมพ์เสีย
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/components/AiQcModal.jsx, src/lib/toast.jsx, src/data/catalog.js, src/components/dashboard/dash-shared.jsx
 */
import AiQcModal from '../AiQcModal.jsx';
import { useToast } from '../../lib/toast.jsx';
import { fmtTHB } from '../../data/catalog.js';
import { CARRIERS, FAIL_REASONS } from './dash-shared.jsx';

/**
 * @param {object} props
 * @param {object} props.oa คืนค่าจาก useOrderActions()
 * @param {object} props.shop ร้าน (เครื่องพิมพ์ + กระเป๋าค่าส่ง)
 * @param {object} props.can ฟีเจอร์ตามแพ็กเกจ
 */
export default function OrderDialogs({ oa, shop: SHOP, can, labelFee, reload }) {
  const toast = useToast();
  const { startDlg, onStartClose, startFor, printerId, setPrinterId, shipDlg, onShipClose, shipFor, shipForm, setShipForm,
    qcFor, setQcFor, setFailFor, dlg, onFailClose, failFor, failForm, setFailForm } = oa;
  return (
    <>
      {/* เริ่มพิมพ์: เลือกเครื่อง */}
      <dialog className="fl" ref={startDlg} onClose={onStartClose}>
        <form method="dialog" style={{ display: 'grid', gap: 14 }}>
          <h2 style={{ fontSize: 20 }}>ยืนยันรับงาน & เริ่มพิมพ์</h2>
          <p className="muted" style={{ fontSize: 14 }}>{startFor && `${startFor.id} • ${startFor.type} ${startFor.color} ${startFor.g} g`}</p>
          <div className="field"><label htmlFor="stP">พิมพ์ด้วยเครื่อง</label>
            <select className="input" id="stP" value={printerId} onChange={e => setPrinterId(e.target.value)}>
              <option value="">อัตโนมัติ (เครื่องที่คิวสั้นที่สุด)</option>
              {(SHOP.printers || []).map(p => <option key={p.id} value={p.id}>{p.name} — คิว {(p.queue || []).length} งาน{p.loaded ? ` • ใส่ ${p.loaded.material} ${p.loaded.color}` : ''}</option>)}
            </select>
          </div>
          <p style={{ fontSize: 13.5 }} className="muted">{can.auto_stock ? 'ระบบจะตัดสต็อกเส้นให้อัตโนมัติ' : 'แพ็กเกจ Free: ระบบไม่ตัดสต็อกให้ อย่าลืมแก้ยอดในเมนูสต็อกเส้น'}</p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}><button className="btn btn-secondary" value="cancel">ยกเลิก</button><button className="btn btn-primary" value="ok">เริ่มพิมพ์</button></div>
        </form>
      </dialog>

      {/* ส่งของ: ใบปะหน้า (Starter+) หรือกรอกเลขพัสดุเอง */}
      <dialog className="fl" ref={shipDlg} onClose={onShipClose}>
        <form method="dialog" style={{ display: 'grid', gap: 14 }}>
          <h2 style={{ fontSize: 20 }}>ส่งของ {shipFor?.id}</h2>
          <div className="radio-list">
            <label className={can.ship_labels ? '' : 'is-off'}><input type="radio" name="sm" checked={shipForm.mode === 'label'} disabled={!can.ship_labels} onChange={() => setShipForm(f => ({ ...f, mode: 'label' }))} />
              <span>ออกใบปะหน้าเรทส่ง {fmtTHB(labelFee)}<small>{can.ship_labels ? `หักจากกระเป๋าค่าส่ง (คงเหลือ ${fmtTHB(SHOP.wallet)}) ได้เลขพัสดุอัตโนมัติ` : 'ใช้ได้ในแพ็กเกจ Starter ขึ้นไป'}</small></span></label>
            <label><input type="radio" name="sm" checked={shipForm.mode === 'manual'} onChange={() => setShipForm(f => ({ ...f, mode: 'manual' }))} /><span>ส่งเอง แล้วกรอกเลขพัสดุ<small>ทุกแพ็กเกจ</small></span></label>
          </div>
          {shipForm.mode === 'manual' && <>
            <div className="field"><label htmlFor="shC">บริษัทขนส่ง</label><select className="input" id="shC" value={shipForm.carrier} onChange={e => setShipForm(f => ({ ...f, carrier: e.target.value }))}>{CARRIERS.map(c => <option key={c}>{c}</option>)}</select></div>
            <div className="field"><label htmlFor="shT">เลขพัสดุ</label><input className="input mono" id="shT" required pattern="[A-Za-z0-9 \-]{6,40}" value={shipForm.tracking} onChange={e => setShipForm(f => ({ ...f, tracking: e.target.value }))} /></div>
          </>}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}><button className="btn btn-secondary" value="cancel" formNoValidate>ยกเลิก</button><button className="btn btn-primary" value="ok">ยืนยันส่งของ</button></div>
        </form>
      </dialog>

      <AiQcModal order={qcFor} onClose={() => { setQcFor(null); reload(); }}
        onPassed={async () => { setQcFor(null); await reload(); toast('ผ่านการตรวจคุณภาพแล้ว ปุ่มส่งของ/ออกใบปะหน้าพัสดุปลดล็อกแล้ว'); }}
        onRecordFail={() => { const o = qcFor; setQcFor(null); reload(); setFailFor(o); }}
        onAppealed={() => { reload(); toast('ส่งคำร้องแล้ว ทีมงานจะติดต่อกลับภายใน 3 ชม.'); }} />
      <dialog className="fl" ref={dlg} onClose={onFailClose}>
        <form method="dialog" style={{ display: 'grid', gap: 14 }}>
          <h2 style={{ fontSize: 20 }}>บันทึกงานพิมพ์เสีย</h2>
          <p className="muted" style={{ fontSize: 14 }}>{failFor && `${failFor.id} ${failFor.type} ${failFor.color}`}</p>
          <div className="field"><label htmlFor="flReason">สาเหตุ</label>
            <select className="input" id="flReason" value={failForm.reason} onChange={e => setFailForm(f => ({ ...f, reason: e.target.value }))}>{FAIL_REASONS.map(r => <option key={r}>{r}</option>)}</select>
          </div>
          <div className="field"><label htmlFor="flG">พลาสติกที่เสีย (กรัม)</label>
            <input className="input mono" id="flG" type="number" min="1" value={failForm.g} onChange={e => setFailForm(f => ({ ...f, g: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}><button className="btn btn-secondary" value="cancel">ยกเลิก</button><button className="btn btn-danger" value="ok">บันทึกและตัดสต็อก</button></div>
        </form>
      </dialog>
    </>
  );
}
