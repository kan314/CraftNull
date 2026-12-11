/**
 * @file src/components/dashboard/OverviewTab.jsx
 * @description แท็บ "ภาพรวม" ของหลังบ้านร้าน: คำขออนุญาตพิมพ์ผลงาน, ตัวเลขเดือนนี้, AI สรุป (Pro Studio), งานรอเริ่มพิมพ์ และงานพิมพ์เสีย
 * @access Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies src/lib/api.js, src/lib/toast.jsx, src/data/catalog.js, src/components/dashboard/dash-shared.jsx,
 *               src/components/dashboard/QueueTable.jsx, src/components/dashboard/TransferBox.jsx
 *               API: /api/seller/ai-summary
 */
import { useState } from 'react';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { fmtTHB } from '../../data/catalog.js';
import { Locked, thTime } from './dash-shared.jsx';
import { QueueTable } from './QueueTable.jsx';
import { TransferBox } from './TransferBox.jsx';
import { DesignerSwitch } from './DesignerPanel.jsx';
import { ENABLE_DESIGNER_BETA } from '../../lib/feature-flags.js';

export default function OverviewTab({ data, setData, queue, waiting, xfers, can, go, act, busy }) {
  const SHOP = data.shop;
  const toast = useToast();
  const [aiBusy, setAiBusy] = useState(false);
  const refreshAi = async () => {
    setAiBusy(true);
    try { const { ai } = await api('/api/seller/ai-summary', { body: {} }); setData(d => ({ ...d, ai })); }
    catch (err) { toast(err.message); } finally { setAiBusy(false); }
  };

  // ตัวเลขสรุป คิดจากข้อมูลจริงของร้าน (ไม่นับออเดอร์ทดลองระบบของผู้ดูแล — ไม่มีเงินจริง)
  const live = queue.filter(o => o.status !== 'cancelled' && !o.test);
  const thisMonth = new Date().toISOString().slice(0, 7);
  const month = live.filter(o => (o.created || '').slice(0, 7) === thisMonth).reduce((s, o) => s + o.total, 0);
  const pending = live.filter(o => o.status !== 'completed_paid_100').reduce((s, o) => s + (o.status === 'escrow_held' ? o.total : o.total - Math.floor(o.total / 2)), 0);
  const low = SHOP.materials.filter(m => m.stock_remaining_grams <= m.low_stock_alert_grams);
  const fails = data.failures;
  const wasted = fails.reduce((s, f) => s + f.grams, 0);

  return (
    <>
            <TransferBox list={xfers} setData={setData} compact />
            <div className="stats">
              <button type="button" className="card stat" onClick={() => go('queue')}><div className="l">ยอดขายเดือนนี้</div><div className="v">{fmtTHB(month)}</div><div className="s">ไม่หัก GP • นับเฉพาะเดือนนี้</div></button>
              <button type="button" className="card stat" onClick={() => go('queue')}><div className="l">เงินที่ยังพักอยู่ในระบบ</div><div className="v">{fmtTHB(pending)}</div><div className="s">จากบัญชีพักเงินกลาง</div></button>
              <button type="button" className="card stat" onClick={() => go('queue')}><div className="l">งานรอพิมพ์</div><div className="v">{waiting}</div><div className="s">{(SHOP.printers || []).length} เครื่องพิมพ์ในร้าน</div></button>
              <button type="button" className={`card stat${low.length ? ' warn' : ''}`} onClick={() => go('inventory')}><div className="l">สต็อกใกล้หมด</div><div className="v">{low.length}</div><div className="s">{low.map(m => m.material_type + ' ' + m.color_name).join(', ') || 'ทุกสีเพียงพอ'}</div></button>
            </div>
            {can.ai_summary ? (
              <section className="card ai-box">
                <span className="ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg></span>
                <div>
                  <div className="ai-h"><strong>สรุปเดือนนี้จากผู้ช่วย AI</strong>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={refreshAi} disabled={aiBusy}>{aiBusy ? 'กำลังสรุป…' : data.ai ? 'สรุปใหม่' : 'สรุปตอนนี้'}</button>
                  </div>
                  {data.ai ? <ul>{data.ai.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>
                    : <p style={{ marginTop: 8, fontSize: 14.5 }}>กด "สรุปตอนนี้" ให้ AI อ่านยอดขาย สต็อก งานเสีย และคิวเครื่องพิมพ์ของร้านคุณ</p>}
                  <p className="foot">
                    {data.ai && <>{data.ai.source === 'ai' ? `สรุปโดย AI (${data.ai.model})` : data.ai.source === 'gemini' ? `สรุปโดย Google Gemini (${data.ai.model})` : 'สรุปอัตโนมัติจากตัวเลข'} • {thTime(data.ai.at)}{data.ai.note ? ` • ${data.ai.note}` : ''} • </>}
                    ส่งให้ AI เฉพาะตัวเลขของร้านนี้ ไม่มีชื่อ เบอร์โทร ที่อยู่ลูกค้า หรือชื่อไฟล์
                  </p>
                </div>
              </section>
            ) : <Locked feature="ai_summary" go={go}>ให้ AI สรุปยอดขาย สต็อกที่ควรสั่ง และสาเหตุงานเสียของร้านคุณทุกเดือน</Locked>}
            {ENABLE_DESIGNER_BETA && <DesignerSwitch go={go} />}
            <section className="sec"><h2>งานที่ต้องเริ่มพิมพ์ <button className="link-btn" onClick={() => go('queue')}>ดูคิวงานทั้งหมด ({queue.length})</button></h2>
              {waiting ? <QueueTable rows={queue.filter(o => o.status === 'escrow_held')} act={act} busy={busy} can={can} vat={SHOP.vat_ok} />
                : <div className="card empty">ไม่มีงานรอเริ่มพิมพ์ งานใหม่ที่ลูกค้าชำระเงินแล้วจะขึ้นที่นี่</div>}
            </section>
            <section className="sec"><h2>งานพิมพ์เสียเดือนนี้ <span className="muted" style={{ fontSize: 14, fontWeight: 400 }}>{fails.length} ครั้ง • เสียเส้น {wasted.toLocaleString()} g</span></h2>
              {fails.length ? <div className="card tbl-wrap"><table className="q ledger">
                <thead><tr><th>เวลา</th><th>งาน</th><th>เส้น</th><th>สาเหตุ</th><th>กรัม</th></tr></thead>
                <tbody>{fails.map(f => <tr key={f.id}><td>{thTime(f.created_at)}</td><td className="mono">{f.order_code || '–'}</td><td>{f.material_type} {f.color_name}</td><td>{f.reason}</td><td className="mono">{f.grams}</td></tr>)}</tbody>
              </table></div> : <div className="card empty">ยังไม่มีบันทึกงานพิมพ์เสียเดือนนี้</div>}
            </section>
    </>
  );
}
