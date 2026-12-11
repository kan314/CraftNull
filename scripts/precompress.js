/**
 * @file scripts/precompress.js
 * @description ปลั๊กอิน Vite: build เสร็จแล้วบีบไฟล์ใน dist/ เป็น .br และ .gz ไว้ล่วงหน้า (server/index.js เลือกส่งให้)
 * @access Internal (ใช้ตอน npm run build เท่านั้น)
 * @dependencies node:zlib
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const br = promisify(brotliCompress), gz = promisify(gzip);
const TEXTY = /\.(js|css|html|svg|json|wasm)$/;   // รูป PNG/JPG บีบมาแล้ว ไม่ต้องทำซ้ำ
const MIN = 1024;

export default function precompress() {
  let dir = 'dist';
  return {
    name: 'craftnull-precompress',
    apply: 'build',
    configResolved(c) { dir = path.resolve(c.root, c.build.outDir); },
    async closeBundle() {
      const files = (await readdir(dir, { recursive: true, withFileTypes: true })).filter(f => f.isFile() && TEXTY.test(f.name));
      await Promise.all(files.map(async f => {
        const file = path.join(f.parentPath ?? f.path, f.name), raw = await readFile(file);
        if (raw.length < MIN) return;
        // ไฟล์ใหญ่มาก (ตัวอ่าน STEP 7.6 MB) ใช้ระดับ 9 ให้ build ไม่นาน
        const q = raw.length > 2e6 ? 9 : 11;
        const [b, g] = await Promise.all([br(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: q, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }), gz(raw, { level: 9 })]);
        await Promise.all([writeFile(`${file}.br`, b), writeFile(`${file}.gz`, g)]);
      }));
    },
  };
}
