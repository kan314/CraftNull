/**
 * @file server/ai.js
 * @description "ผู้ช่วย AI สรุปเดือนนี้" ของร้าน (แพ็กเกจ Pro Studio) — ให้บริการ AI (Sector 3) เขียนสรุป
 * @access Public (แนะนำวัสดุ) / Private (Shop Owner — เจ้าของร้านของตัวเองเท่านั้น)
 * @dependencies server/http.js, server/ai-client.js
 *               ตาราง: orders, shop_failures, shop_materials, shops
 *
 * Workflow:
 *   1. shopStats()  รวมตัวเลขของร้านนี้ร้านเดียวด้วย SQL: ยอดขายแยกวัสดุ งานแต่ละสถานะ งานเสีย สต็อก คิวเครื่องพิมพ์
 *      [RULE] PII-sanitization boundary: ไม่มีชื่อ เบอร์โทร ที่อยู่ลูกค้า และชื่อไฟล์ (ชื่อไฟล์อาจมีชื่อคน/บริษัท)
 *             มีแต่ตัวเลขและชื่อวัสดุ — บริการ AI ปฏิเสธฟิลด์อื่นซ้ำอีกชั้น
 *   2. aiSummary()  ส่ง { shop_id, stats } ไปที่ AI_SERVICE_URL/v1/shop-summary (บริการ AI เลือกรุ่นหลัก/สำรองเอง)
 *      ไม่ได้ตั้ง AI_SERVICE_URL หรือบริการ AI ล่ม → ใช้ "สูตรสรุปอัตโนมัติ" (rules) แทน หน้าเว็บยังมีสรุปให้ดูเสมอ
 *   3. เก็บผลไว้ที่ shops.ai_summary จะได้ไม่ต้องเรียก AI ทุกครั้งที่เปิดหน้า (กดสรุปใหม่ได้ทุก 10 นาที)
 *
 * ตั้งค่าใน .env: AI_SERVICE_URL, AI_INTERNAL_API_KEY (ดู server/ai-client.js)
 *   ชื่อรุ่น/กุญแจของผู้ให้บริการ LLM (LLM_*) ตั้งที่บริการ AI เท่านั้น — เว็บไม่ถือกุญแจ LLM
 */

import { aiServiceConfigured, callAiService } from './ai-client.js';
import { HttpError } from './http.js';

const REFRESH_MINUTES = 10;
const num = n => Number(n) || 0;

/* ขั้นที่ 1: รวมตัวเลขของร้าน (เฉพาะเดือนนี้) */
export async function shopStats(db, shopCode) {
  const q = (sql, p = [shopCode]) => db.query(sql, p).then(r => r.rows);
  const monthStart = `date_trunc('month', now())`;
  const [sales, status, fails, stock, [shop]] = await Promise.all([
    q(`SELECT material, count(*)::int AS orders, sum(total_thb)::float8 AS baht, sum(qty)::int AS pieces, sum(grams)::int AS grams
         FROM orders WHERE shop_code = $1 AND status NOT IN ('awaiting_payment', 'cancelled') AND NOT is_test_order AND created_at >= ${monthStart}
        GROUP BY material ORDER BY baht DESC`),
    q(`SELECT status, count(*)::int AS n FROM orders WHERE shop_code = $1 AND status <> 'awaiting_payment' AND NOT is_test_order GROUP BY status`),
    q(`SELECT reason, count(*)::int AS times, sum(grams)::int AS grams FROM shop_failures
        WHERE shop_code = $1 AND created_at >= ${monthStart} GROUP BY reason ORDER BY times DESC`),
    q(`SELECT material_type AS material, color_name AS color, stock_remaining_grams AS grams, low_stock_alert_grams AS alert
         FROM shop_materials WHERE shop_code = $1 ORDER BY stock_remaining_grams`),
    q(`SELECT printers FROM shops WHERE shop_code = $1`),
  ]);
  const total = sales.reduce((s, r) => s + num(r.baht), 0);
  return {
    month: new Date().toISOString().slice(0, 7),
    sales_total_thb: Math.round(total),
    sales_by_material: sales.map(r => ({ ...r, share_pct: total ? Math.round((num(r.baht) / total) * 100) : 0 })),
    orders_by_status: Object.fromEntries(status.map(r => [r.status, r.n])),
    failures: fails,
    low_stock: stock.filter(r => r.grams <= r.alert),
    stock_count: stock.length,
    printers: (shop?.printers || []).map(p => ({ name: p.name, queue: (p.queue || []).length, loaded: p.loaded ? `${p.loaded.material} ${p.loaded.color}` : null })),
  };
}

/* สูตรสรุปอัตโนมัติ (ใช้เมื่อบริการ AI ไม่พร้อม) — คิดจากตัวเลขตรง ๆ */
export function ruleSummary(s) {
  const out = [];
  if (s.sales_by_material.length) {
    const top = s.sales_by_material[0];
    out.push(`ยอดขายเดือนนี้ ฿${s.sales_total_thb.toLocaleString('en-US')} วัสดุที่ทำเงินมากสุดคือ ${top.material} (${top.share_pct}% ของยอด, ${top.orders} งาน)`);
  } else out.push('เดือนนี้ยังไม่มีงานที่ลูกค้าชำระเงิน');
  const waiting = s.orders_by_status.escrow_held || 0;
  if (waiting) out.push(`มี ${waiting} งานที่ลูกค้าจ่ายแล้วแต่ยังไม่เริ่มพิมพ์ — เริ่มเร็วช่วยให้คะแนนส่งตรงเวลาดีขึ้น`);
  if (s.failures.length) {
    const g = s.failures.reduce((a, f) => a + num(f.grams), 0), t = s.failures.reduce((a, f) => a + f.times, 0);
    out.push(`งานเสีย ${t} ครั้ง เสียเส้นรวม ${g} g สาเหตุที่เจอบ่อยสุดคือ ${s.failures[0].reason} (${s.failures[0].times} ครั้ง)`);
  } else out.push('เดือนนี้ยังไม่มีบันทึกงานพิมพ์เสีย');
  if (s.low_stock.length) out.push(`ควรสั่งเส้นเพิ่ม: ${s.low_stock.map(m => `${m.material} ${m.color} เหลือ ${m.grams} g`).join(', ')}`);
  else if (s.stock_count) out.push('สต็อกเส้นทุกสีอยู่เหนือจุดแจ้งเตือน');
  const busy = s.printers.filter(p => p.queue > 0);
  if (s.printers.length > 1 && busy.length) out.push(`คิวเครื่องพิมพ์: ${s.printers.map(p => `${p.name} ${p.queue} งาน`).join(', ')}`);
  return out.slice(0, 5);
}

/* ขั้นที่ 2: ให้บริการ AI เขียนสรุป (ส่งแค่ตัวเลขของร้านนี้) */
async function aiSummary(shopCode, stats) {
  const out = await callAiService('/v1/shop-summary', { shop_id: shopCode, stats });
  const bullets = Array.isArray(out.bullets) ? out.bullets.map(b => String(b).slice(0, 400)).filter(Boolean).slice(0, 5) : [];
  if (!bullets.length) throw new Error('empty answer');
  return { bullets, model: String(out.model || '').slice(0, 80) };
}

/* ขั้นที่ 3: สรุปใหม่แล้วเก็บไว้ (force = ผู้ใช้กดปุ่ม "สรุปใหม่") */
export async function refreshSummary(db, shopCode, { force = false } = {}) {
  const { rows: [{ ai_summary: old }] } = await db.query('SELECT ai_summary FROM shops WHERE shop_code = $1', [shopCode]);
  const age = old ? (Date.now() - new Date(old.at).getTime()) / 60000 : Infinity;
  // [RULE] สรุปด้วย AI แล้วกดซ้ำได้ทุก 10 นาที (คุมค่าใช้จ่าย LLM) — 'gemini' คือแถวเก่าก่อนย้ายมาใช้บริการ AI
  if (old && force && ['ai', 'gemini'].includes(old.source) && age < REFRESH_MINUTES) {
    throw new HttpError(429, `เพิ่งสรุปไปเมื่อ ${Math.max(1, Math.round(age))} นาทีที่แล้ว ลองใหม่ได้อีกครั้งใน ${Math.ceil(REFRESH_MINUTES - age)} นาที`);
  }
  if (old && !force) return old;
  const stats = await shopStats(db, shopCode);
  let out = { at: new Date().toISOString(), source: 'rules', bullets: ruleSummary(stats) };
  if (aiServiceConfigured()) {
    try { out = { at: out.at, source: 'ai', ...(await aiSummary(shopCode, stats)) }; }
    catch (e) { console.error('[ai] service', e.message); out.note = 'ระบบ AI ไม่ตอบ ใช้สรุปอัตโนมัติแทน'; }
  } else out.note = 'ยังไม่ได้ตั้งค่าบริการ AI ใช้สรุปอัตโนมัติจากตัวเลขแทน';
  await db.query('UPDATE shops SET ai_summary = $1 WHERE shop_code = $2', [JSON.stringify(out), shopCode]);
  return out;
}
