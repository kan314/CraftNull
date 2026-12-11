# CraftNull web (Sector 1) — หน้าเว็บ React (build ด้วย Vite) + API Node บนพอร์ตเดียว (3000)
# multi-stage: deps → build → prod-deps → runtime (image สุดท้ายไม่มีเครื่องมือ build / devDependencies)
# สร้างได้ทั้ง ARM64 (Raspberry Pi 5) และ AMD64 (Cloud Run / VPS):
#   docker buildx build --platform linux/arm64,linux/amd64 -t <registry>/craftnull-web:latest .
# [RULE] ไม่มี host / IP / พอร์ตของฐานข้อมูลหรือบริการ AI ฝังใน image — อ่านจาก env ตอนรันเท่านั้น

# ---------- 1) ติดตั้ง dependency ทั้งหมด (ใช้ build) ----------
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ---------- 2) build หน้าเว็บ → dist/ ----------
FROM deps AS build
# ค่า VITE_* ถูกฝังตอน build (เป็นค่าสาธารณะเท่านั้น ห้ามใส่ความลับ)
ARG VITE_LINE_OA_ID=""
ENV VITE_LINE_OA_ID=${VITE_LINE_OA_ID}
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
# ปลั๊กอินบีบไฟล์ตอน build (vite.config.js เรียกใช้)
COPY scripts/precompress.js ./scripts/precompress.js
RUN npm run build

# ---------- 3) dependency สำหรับรันอย่างเดียว ----------
FROM node:22-bookworm-slim AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# ---------- 4) runtime ----------
FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
COPY --chown=node:node server ./server
# เซิร์ฟเวอร์ใช้สูตรราคา/จังหวัด/ค่าส่งชุดเดียวกับหน้าเว็บ (src/lib, src/data)
COPY --chown=node:node src/lib ./src/lib
COPY --chown=node:node src/data ./src/data

# ไม่รันด้วย root (uid 1000 = node) — โฟลเดอร์อัปโหลดบนดิสก์ต้อง chown 1000:1000
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server/index.js"]
