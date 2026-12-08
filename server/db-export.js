/**
 * @file server/db-export.js
 * @description ส่งออกข้อมูลทุกตารางเป็นไฟล์ SQL ด้วย Node ล้วน (ไม่ต้องมีโปรแกรม pg_dump) + กู้คืนจากไฟล์นั้น
 * @access Internal (เรียกจาก server/backup.js และ server/backup-cli.js)
 * @dependencies ตาราง: ทุกตารางใน schema public (อ่านรายชื่อจาก pg_class / pg_attribute / pg_constraint)
 *
 * ไฟล์ที่ได้ = ข้อมูลอย่างเดียว (โครงสร้างตารางมาจาก server/schema.sql ที่เว็บรันทุกครั้งที่เปิด):
 *   -- craftnull-js-export v1
 *   BEGIN; TRUNCATE ทุกตาราง; ปิด trigger ชั่วคราว;
 *   INSERT ... SELECT ... FROM json_populate_recordset(...)   ← เรียงตารางแม่ก่อนลูกตาม foreign key
 *   ตั้งเลขลำดับ (sequence) ต่อจากค่าสูงสุด; เปิด trigger คืน; COMMIT;
 *   -- meta: {exported_at, kind, database_host, row_counts}
 * [RULE] อ่านทุกตารางใน transaction แบบ REPEATABLE READ READ ONLY เดียว = ภาพข้อมูล ณ วินาทีเดียวกันทั้งไฟล์ และไม่เขียนอะไรเลย
 * [RULE] ใช้ได้ทั้ง PGlite และ PostgreSQL จริง — ย้ายข้อมูลจากเครื่องนักพัฒนาขึ้นเซิร์ฟเวอร์ได้ด้วยไฟล์เดียวกัน
 * [PROCESS] กู้คืนทั้งไฟล์ใน transaction เดียว (BEGIN … COMMIT ในไฟล์) — พังกลางทาง = ข้อมูลเดิมไม่เปลี่ยน
 */
import { randomBytes } from 'node:crypto';

export const EXPORT_MAGIC = '-- craftnull-js-export v1';
const qi = s => `"${String(s).replace(/"/g, '""')}"`;
const ql = s => `'${String(s).replace(/'/g, "''")}'`;

/* เรียงตาราง แม่ก่อนลูก (ตาม foreign key) — อ้างถึงตัวเอง/วนกันไม่นับ ตารางที่วนกันต่อท้าย */
function order(tables, deps) {
  const out = [], seen = new Set(), visiting = new Set();
  const parents = new Map(tables.map(t => [t, deps.filter(d => d.child === t && d.parent !== t && tables.includes(d.parent)).map(d => d.parent)]));
  const visit = t => {
    if (seen.has(t) || visiting.has(t)) return;
    visiting.add(t);
    for (const p of parents.get(t)) visit(p);
    visiting.delete(t); seen.add(t); out.push(t);
  };
  tables.forEach(visit);
  return out;
}

async function plan(q) {
  const { rows: t } = await q(`SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                                WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relispartition ORDER BY 1`);
  const { rows: deps } = await q(`SELECT c1.relname AS child, c2.relname AS parent FROM pg_constraint k
                                   JOIN pg_class c1 ON c1.oid = k.conrelid JOIN pg_class c2 ON c2.oid = k.confrelid
                                   JOIN pg_namespace n ON n.oid = c1.relnamespace WHERE k.contype = 'f' AND n.nspname = 'public'`);
  // คอลัมน์ที่ใส่ค่าได้ (ไม่รวมคอลัมน์คำนวณ GENERATED) + ชนิด bytea (แบ่งชุดเล็กลง) + sequence ของคอลัมน์
  const { rows: cols } = await q(`SELECT c.relname AS tbl, a.attname AS col, a.atttypid = 'bytea'::regtype AS is_bytea,
                                         pg_get_serial_sequence(quote_ident(n.nspname) || '.' || quote_ident(c.relname), a.attname) AS seq
                                    FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
                                   WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = ''
                                   ORDER BY c.relname, a.attnum`);
  const names = order(t.map(r => r.name), deps);
  return names.map(name => {
    const c = cols.filter(r => r.tbl === name);
    return { name, cols: c.map(r => r.col), bytea: c.some(r => r.is_bytea), seqs: c.filter(r => r.seq).map(r => ({ col: r.col, seq: r.seq })) };
  });
}

/**
 * เขียนข้อมูลทุกตารางเป็น SQL ทีละส่วนผ่าน write(text)
 * @param {object} db การเชื่อมต่อจาก getDb() (ต้องมี transaction)
 * @param {(chunk: string) => Promise<void>|void} write
 * @param {{kind?: string, host?: string}} [meta]
 * @returns {Promise<{row_counts: Record<string, number>, tables: number}>}
 */
export async function exportSql(db, write, meta = {}) {
  return db.transaction(async tx => {
    await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    const tables = await plan(tx.query);
    const tag = `$cn_${randomBytes(4).toString('hex')}$`;
    const counts = {};
    await write(`${EXPORT_MAGIC}\n-- ข้อมูลอย่างเดียว: โครงสร้างตารางมาจาก server/schema.sql — กู้คืนด้วย npm run db:restore\n`
      + `-- exported_at: ${new Date().toISOString()}\nBEGIN;\nSET LOCAL client_min_messages = warning;\n`
      + `TRUNCATE TABLE ${tables.map(t => qi(t.name)).join(', ')} RESTART IDENTITY CASCADE;\n`
      + tables.map(t => `ALTER TABLE ${qi(t.name)} DISABLE TRIGGER USER;\n`).join(''));
    for (const t of tables) {
      counts[t.name] = 0;
      if (!t.cols.length) continue;
      const list = t.cols.map(qi).join(', '), size = t.bytea ? 5 : 500;
      for (let off = 0; ; off += size) {
        // [PROCESS] ให้ฐานข้อมูลแปลงแถวเป็น JSON เอง (ชนิดข้อมูลถูกต้องทุกชนิด: วันที่ ตัวเลข array jsonb bytea)
        const { rows: [r] } = await tx.query(`SELECT count(*)::int AS n, coalesce(json_agg(x), '[]')::text AS j
                                                 FROM (SELECT ${list} FROM ${qi(t.name)} ORDER BY ctid LIMIT ${size} OFFSET ${off}) x`);
        if (!r.n) break;
        const dq = r.j.includes(tag) ? `$cn_${randomBytes(8).toString('hex')}$` : tag;
        await write(`INSERT INTO ${qi(t.name)} (${list}) OVERRIDING SYSTEM VALUE SELECT ${list} FROM json_populate_recordset(NULL::${qi(t.name)}, ${dq}${r.j}${dq});\n`);
        counts[t.name] += r.n;
        if (r.n < size) break;
      }
    }
    await write(tables.flatMap(t => t.seqs.map(s =>
      `SELECT setval(${ql(s.seq)}, COALESCE((SELECT max(${qi(s.col)}) FROM ${qi(t.name)}), 0) + 1, false);\n`)).join('')
      + tables.map(t => `ALTER TABLE ${qi(t.name)} ENABLE TRIGGER USER;\n`).join('')
      + `COMMIT;\n-- meta: ${JSON.stringify({ exported_at: new Date().toISOString(), kind: meta.kind, database_host: meta.host, tables: tables.length, row_counts: counts })}\n`);
    return { row_counts: counts, tables: tables.length };
  });
}

/** กู้คืนจากข้อความ SQL ที่ exportSql สร้าง — [RULE] ต้องขึ้นต้นด้วย EXPORT_MAGIC เท่านั้น (กันรันไฟล์ SQL อื่น) */
export async function restoreSql(db, sql) {
  if (!sql.startsWith(EXPORT_MAGIC)) throw new Error('ไฟล์นี้ไม่ใช่ไฟล์สำรองแบบ craftnull-js-export');
  const a = sql.indexOf('\nBEGIN;\n'), z = sql.lastIndexOf('\nCOMMIT;\n');
  if (a < 0 || z < a) throw new Error('ไฟล์สำรองไม่ครบ (ไม่มี BEGIN/COMMIT) — ไฟล์อาจถูกตัดกลางทาง');
  // รันในสายเดียว + transaction ของ db (พัง = ROLLBACK บนสายเดียวกัน ไม่ค้างใน Pool)
  await db.transaction(tx => tx.exec(sql.slice(a + 8, z + 1)));
}
