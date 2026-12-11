-- =============================================================================
-- server/schema.sql — แบบแปลนของฐานข้อมูล CraftNull (PostgreSQL)
-- -----------------------------------------------------------------------------
-- ฐานข้อมูลเปรียบเหมือน "ตู้เอกสาร" ที่มีหลายลิ้นชัก แต่ละลิ้นชักคือ "ตาราง" (TABLE)
-- แต่ละตารางมี "คอลัมน์" (ช่องข้อมูล) และ "แถว" (ข้อมูลหนึ่งรายการ)
--
-- ภาพรวมความสัมพันธ์ (เส้น ──> คือ "อ้างถึง" ด้วยรหัส):
--
--   users (ผู้ใช้: ลูกค้า / ร้าน) ──┬──> sessions      (ใครกำลังล็อกอินอยู่)
--                                 ├──> shops.user_id (ร้านนี้เป็นของใคร)
--                                 └──> orders.buyer_id     (ใครเป็นคนสั่ง)
--   shops (ร้านพิมพ์) ──┬──> shop_materials  (ร้านมีเส้นพลาสติกสีอะไร เหลือกี่กรัม)
--                       ├──> showcase_items  (ผลงานที่ร้านโชว์) ──> images (รูป)
--                       └──> orders.shop_code (ออเดอร์นี้ส่งไปร้านไหน)
--   orders (คำสั่งซื้อ) ──> order_events (ประวัติทุกขั้น: จ่ายเงิน เริ่มพิมพ์ ส่งของ ...)
--
-- ไฟล์นี้ถูกรันทุกครั้งที่เซิร์ฟเวอร์เปิด (ดู db.js) จึงต้อง "รันซ้ำได้ไม่พัง":
--   CREATE TABLE IF NOT EXISTS   = สร้างตารางเฉพาะถ้ายังไม่มี
--   ADD COLUMN IF NOT EXISTS     = เพิ่มช่องใหม่ให้ตารางเก่า โดยข้อมูลเดิมไม่หาย
-- =============================================================================


-- ── ร้านพิมพ์ ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS shops (
  shop_code            text PRIMARY KEY,                 -- รหัสร้าน เช่น PRO-BKK04 (ห้ามซ้ำ)
  shop_name            text NOT NULL,                    -- ชื่อร้านที่ลูกค้าเห็น
  logo_color           text NOT NULL DEFAULT '#1D4ED8',  -- สีพื้นโลโก้
  quality_tier         text NOT NULL CHECK (quality_tier IN ('pro', 'amateur')),            -- ระดับร้าน
  saas_plan            text NOT NULL CHECK (saas_plan IN ('free', 'starter', 'pro_studio')), -- แพ็กเกจที่ร้านจ่าย
  location_visibility  text NOT NULL CHECK (location_visibility IN ('hidden', 'province_only', 'full_address')), -- ร้านยอมให้เห็นที่อยู่แค่ไหน
  province             text NOT NULL,
  full_address         text NOT NULL DEFAULT '',
  bio                  text NOT NULL DEFAULT '',          -- คำแนะนำร้าน
  printer              jsonb NOT NULL,   -- เครื่องพิมพ์ { model, x, y, z } หน่วยมิลลิเมตร
  cost                 jsonb NOT NULL,   -- ต้นทุนต่อชั่วโมง { depr ค่าเสื่อม, elec ค่าไฟ, nozzle หัวฉีด, fail % เผื่อเสีย, margin % กำไร }
  on_time_pct          numeric(5,2) NOT NULL DEFAULT 0,   -- ส่งตรงเวลากี่ %
  jobs_done            integer NOT NULL DEFAULT 0,        -- ทำงานเสร็จไปแล้วกี่งาน
  accepting            boolean NOT NULL DEFAULT true,     -- ตอนนี้รับงานอยู่ไหม
  created_at           timestamptz NOT NULL DEFAULT now()
);

-- ── สต็อกเส้นพลาสติกของแต่ละร้าน ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS shop_materials (
  id                     serial PRIMARY KEY,               -- serial = เลขรันอัตโนมัติ 1, 2, 3, ...
  shop_code              text NOT NULL REFERENCES shops(shop_code) ON DELETE CASCADE, -- เป็นของร้านไหน (ลบร้าน = ลบสต็อกตาม)
  material_type          text NOT NULL,                    -- PLA / PETG / ABS ...
  color_name             text NOT NULL,                    -- ชื่อสีภาษาไทย
  color_hex              text NOT NULL,                    -- รหัสสีสำหรับวาดบนจอ
  price_per_gram_thb     numeric(8,3) NOT NULL,            -- ราคาต่อกรัม
  stock_remaining_grams  integer NOT NULL DEFAULT 0,       -- เหลือกี่กรัม
  low_stock_alert_grams  integer NOT NULL DEFAULT 200      -- ต่ำกว่านี้ให้เตือน "ใกล้หมด"
);
CREATE INDEX IF NOT EXISTS shop_materials_shop_idx ON shop_materials (shop_code); -- index = สารบัญ ช่วยค้นเร็วขึ้น

-- ── รูปภาพ (เก็บตัวไฟล์ไว้ในฐานข้อมูลเลย สำรองข้อมูลครั้งเดียวได้ทั้งหมด) ──────────────
CREATE TABLE IF NOT EXISTS images (
  id          serial PRIMARY KEY,
  mime_type   text NOT NULL CHECK (mime_type IN ('image/svg+xml', 'image/jpeg', 'image/png', 'image/webp')), -- ชนิดไฟล์
  bytes       bytea NOT NULL,      -- bytea = เก็บข้อมูลไบนารี (ตัวไฟล์รูปจริง ๆ)
  byte_size   integer NOT NULL,
  width       integer,
  height      integer,
  alt         text NOT NULL DEFAULT '',   -- คำบรรยายรูป สำหรับผู้พิการทางสายตา
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ── ผลงานที่ร้านเอามาโชว์ในหน้า "สำรวจผลงาน" ────────────────────────────────────
CREATE TABLE IF NOT EXISTS showcase_items (
  showcase_id      serial PRIMARY KEY,
  shop_code        text NOT NULL REFERENCES shops(shop_code) ON DELETE CASCADE,
  title            text NOT NULL,
  category         text NOT NULL,
  material_used    text NOT NULL,
  layer_height_mm  numeric(4,2) NOT NULL,          -- ความหนาชั้นพิมพ์
  color_hex        text NOT NULL,
  shape            text NOT NULL DEFAULT 'box',    -- รูปทรงที่ใช้วาดแทน ถ้ายังไม่มีรูปถ่าย
  ratio            numeric(4,2) NOT NULL DEFAULT 1, -- สัดส่วนรูป สูง ÷ กว้าง
  bg_hex           text NOT NULL DEFAULT '#E9ECF0',
  client_name      text,                            -- ลูกค้าที่จ้างงานนี้ (แสดงเมื่อลูกค้ายินยอม)
  client_type      text,
  client_qty       integer,
  client_date      text,
  image_id         integer REFERENCES images(id) ON DELETE SET NULL, -- รูปของผลงาน (ลบรูป = ช่องนี้ว่าง)
  is_public        boolean NOT NULL DEFAULT true,   -- false = ซ่อนไว้ ไม่โชว์หน้าเว็บ
  sort_order       integer NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS showcase_shop_idx ON showcase_items (shop_code);
CREATE INDEX IF NOT EXISTS showcase_category_idx ON showcase_items (category);


-- ── ผู้ใช้ทุกคน: ทั้งลูกค้า (buyer) และเจ้าของร้าน (seller) อยู่ตารางเดียวกัน ─────────────
-- แยกกันด้วยช่อง role  และเข้าระบบได้ 3 แบบ (provider):
--   local    = สมัครด้วยอีเมล/เบอร์โทร + รหัสผ่าน
--   google   = เข้าด้วยบัญชี Google
--   line     = เข้าด้วยบัญชี LINE
--   facebook = บัญชีเก่าเท่านั้น (เลิกใช้แล้ว สมัครใหม่ไม่ได้ เก็บค่าไว้ไม่ให้แถวเดิมหาย)
--   demo     = บัญชีตัวอย่างสำหรับทดลองระบบ (ไม่มีรหัสผ่าน ปิดได้ในเว็บจริง)
CREATE TABLE IF NOT EXISTS users (
  id             serial PRIMARY KEY,
  provider       text NOT NULL,
  provider_id    text NOT NULL,   -- local: อีเมลหรือเบอร์ที่ใช้ล็อกอิน / google, line: รหัสผู้ใช้จากเว็บนั้น
  email          text,
  name           text NOT NULL,
  avatar_url     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  last_login_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_id)  -- คนเดียวกันสมัครซ้ำด้วยช่องทางเดิมไม่ได้
);
-- ช่องที่เพิ่มทีหลัง (ฐานข้อมูลเก่าจะได้ช่องใหม่โดยไม่เสียข้อมูล)
ALTER TABLE users ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'buyer';
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone text;
-- password_hash: เก็บ "ลายนิ้วมือ" ของรหัสผ่าน ไม่ใช่ตัวรหัสผ่านจริง (ดูวิธีทำใน accounts.js)
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash text;
-- โปรไฟล์ที่ผู้ใช้แก้เองในหน้า /profile (บันทึกลงฐานข้อมูลถาวร)
--   ship_address       ที่อยู่จัดส่งที่ใช้ประจำ (เติมให้อัตโนมัติตอนชำระเงิน)
--   profile_edited_at  แก้โปรไฟล์ล่าสุดเมื่อไร — ถ้ามีค่า การล็อกอิน Google ครั้งถัดไปจะไม่ทับชื่อ/อีเมลที่ผู้ใช้ตั้งเอง
ALTER TABLE users ADD COLUMN IF NOT EXISTS ship_address text NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_edited_at timestamptz;
-- กฎตรวจค่า: ลบของเก่าแล้วใส่ใหม่ทุกครั้ง เพื่อให้กฎล่าสุดมีผลเสมอ
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_provider_check;
ALTER TABLE users ADD CONSTRAINT users_provider_check CHECK (provider IN ('local', 'google', 'line', 'facebook', 'demo'));
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('buyer', 'seller', 'admin', 'SUPER_ADMIN'));

-- ── ร้านทุกร้านต้องเป็นของผู้ใช้จริง ─────────────────────────────────────────────────
-- shops.user_id → users(id) ON DELETE CASCADE: ลบผู้ใช้ = ลบร้านตาม (ร้านที่ยังมีคำสั่งซื้อค้างอยู่จะลบไม่ได้ เพราะ orders กันไว้)
-- ฐานข้อมูลเก่าใช้ชื่อ owner_user_id → เปลี่ยนชื่อเป็น user_id
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'shops' AND column_name = 'owner_user_id')
     AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'shops' AND column_name = 'user_id') THEN
    ALTER TABLE shops RENAME COLUMN owner_user_id TO user_id;
  END IF;
END $$;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS user_id integer;
ALTER TABLE shops DROP CONSTRAINT IF EXISTS shops_owner_user_id_fkey;
ALTER TABLE shops DROP CONSTRAINT IF EXISTS shops_user_id_fkey;
ALTER TABLE shops ADD CONSTRAINT shops_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
DROP INDEX IF EXISTS shops_owner_idx;
CREATE UNIQUE INDEX IF NOT EXISTS shops_user_idx ON shops (user_id);   -- 1 คน มีได้ 1 ร้าน
-- (ร้านที่ไม่มีเจ้าของจะถูกลบท้ายไฟล์นี้ หลังสร้างตาราง orders แล้ว)

-- ── ผลงานต้องเป็นของผู้ใช้จริงเท่านั้น ────────────────────────────────────────────────
-- user_id = เจ้าของผลงาน (ลบผู้ใช้ = ลบผลงานตาม) / shop_code = ร้านที่โพสต์ (ลบร้าน = ลบผลงานตาม)
-- อยู่ตรงนี้ (หลังตาราง users) เพราะ foreign key ต้องอ้างตารางที่สร้างแล้ว
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS user_id integer REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT true;
DO $$ BEGIN   -- ฐานข้อมูลเก่าใช้ชื่อ is_published → ย้ายค่ามาที่ is_public แล้วลบช่องเก่า
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'showcase_items' AND column_name = 'is_published') THEN
    UPDATE showcase_items SET is_public = is_published;
    ALTER TABLE showcase_items DROP COLUMN is_published;
  END IF;
END $$;
-- เติมเจ้าของจากร้าน แล้วลบผลงานตกค้าง: ไม่มีเจ้าของ หรือเจ้าของไม่ใช่เจ้าของร้านนั้นแล้ว
-- [RULE] ล้างข้อมูลครั้งเดียวตอนย้ายโครงสร้าง (ขณะ user_id ยังว่างได้) — เปิดเซิร์ฟเวอร์ครั้งต่อ ๆ ไปจะไม่ลบอะไรอีก
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'showcase_items'
              AND column_name = 'user_id' AND is_nullable = 'YES') THEN
    UPDATE showcase_items i SET user_id = s.user_id FROM shops s
     WHERE s.shop_code = i.shop_code AND i.user_id IS NULL AND s.user_id IS NOT NULL;
    DELETE FROM showcase_items i
     WHERE i.user_id IS NULL
        OR NOT EXISTS (SELECT 1 FROM shops s WHERE s.shop_code = i.shop_code AND s.user_id = i.user_id);
    -- รูปที่ไม่มีผลงานไหนใช้แล้ว (ตอนนั้นตาราง images ใช้กับผลงานอย่างเดียว)
    DELETE FROM images img WHERE NOT EXISTS (SELECT 1 FROM showcase_items i WHERE i.image_id = img.id);
  END IF;
END $$;
ALTER TABLE showcase_items ALTER COLUMN user_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS showcase_user_idx ON showcase_items (user_id);

-- ── การล็อกอินที่ยังใช้งานอยู่ ─────────────────────────────────────────────────────
-- เก็บแค่ hash ของตั๋ว (token) ตัวตั๋วจริงอยู่ในคุกกี้ของเบราว์เซอร์
-- ถ้ามีคนขโมยฐานข้อมูลไป ก็เอา hash ไปใช้ล็อกอินแทนไม่ได้
CREATE TABLE IF NOT EXISTS sessions (
  token_hash  text PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL,       -- หมดอายุเมื่อไร
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);

-- ── บัตรคิวชั่วคราวตอนกดเข้าระบบด้วย Google / LINE (อายุ 10 นาที) ─────────────────
CREATE TABLE IF NOT EXISTS oauth_states (
  state          text PRIMARY KEY,     -- รหัสสุ่มที่ต้องตรงกันตอนขาไปและขากลับ
  provider       text NOT NULL,
  code_verifier  text NOT NULL,        -- ใช้ยืนยันกับ Google/LINE ว่าเราคือคนเดิม (PKCE)
  next_path      text NOT NULL DEFAULT '/',  -- ล็อกอินเสร็จแล้วพากลับหน้าไหน
  created_at     timestamptz NOT NULL DEFAULT now()
);


-- ── คำสั่งซื้อ ──────────────────────────────────────────────────────────────────
-- สถานะของออเดอร์เดินทางตามลูกศรนี้ (ระบบพักเงินกลาง งวดแรก 20–50% ตามระดับร้าน — orders.escrow_upfront_pct):
--
--   awaiting_payment ──(ลูกค้าโอนเงิน สลิปผ่าน)──> escrow_held        เงินพักไว้ที่ CraftNull
--        │                                            │
--        └──(ยกเลิก)──> cancelled <──(ยกเลิก)─────────┘
--                                                     │ ร้านกด "เริ่มพิมพ์"  → ร้านได้เงินงวดแรก
--                                                     v
--                                            printing_paid_50
--                                                     │ ร้านกด "ส่งของ" + เลขพัสดุ
--                                                     v
--                                                  shipped
--                                                     │ ลูกค้ากด "ได้รับสินค้า" → ร้านได้ส่วนที่เหลือ
--                                                     v
--                                           completed_paid_100
CREATE TABLE IF NOT EXISTS orders (
  id             serial PRIMARY KEY,
  order_code     text UNIQUE,                 -- เลขที่คนอ่าน เช่น ORD-202612-0007
  buyer_id       integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,   -- ใครสั่ง (ลบผู้ใช้ที่มีออเดอร์ไม่ได้)
  shop_code      text NOT NULL REFERENCES shops(shop_code) ON DELETE RESTRICT, -- สั่งร้านไหน
  file_name      text NOT NULL,               -- ชื่อไฟล์ 3D
  preview_shape  text NOT NULL DEFAULT 'box', -- รูปทรงที่ใช้วาดภาพตัวอย่าง
  material       text NOT NULL,
  color_name     text NOT NULL,
  color_hex      text NOT NULL,
  quality        text NOT NULL DEFAULT '',    -- เช่น "มาตรฐาน 0.20 mm"
  layer_mm       text NOT NULL DEFAULT '0.20',
  strength       text NOT NULL DEFAULT '',
  qty            integer NOT NULL CHECK (qty BETWEEN 1 AND 500),
  grams          integer NOT NULL DEFAULT 0 CHECK (grams >= 0),  -- พลาสติกที่ใช้ทั้งหมด (ใช้ตัดสต็อกร้าน)
  print_time     text NOT NULL DEFAULT '',
  dims           text NOT NULL DEFAULT '',
  total_thb      numeric(10,2) NOT NULL CHECK (total_thb > 0),   -- ยอดเงินทั้งหมด
  status         text NOT NULL DEFAULT 'awaiting_payment'
                 CHECK (status IN ('awaiting_payment', 'escrow_held', 'printing_paid_50', 'shipped', 'completed_paid_100', 'cancelled')),
  ship_name      text NOT NULL DEFAULT '',    -- ชื่อผู้รับ (ข้อมูลส่วนตัว: เห็นได้เฉพาะผู้สั่งกับร้าน)
  ship_phone     text NOT NULL DEFAULT '',
  ship_address   text NOT NULL DEFAULT '',
  carrier        text,                        -- บริษัทขนส่ง
  tracking       text,                        -- เลขพัสดุ
  photos         integer NOT NULL DEFAULT 0,  -- ร้านถ่ายรูปชิ้นงานก่อนส่งกี่รูป
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_buyer_idx ON orders (buyer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_shop_idx ON orders (shop_code, created_at DESC);

-- ── สมุดบันทึกของแต่ละออเดอร์ (ใช้ทำไทม์ไลน์ "ติดตามพัสดุ") ───────────────────────────
-- ทุกครั้งที่สถานะเปลี่ยน ระบบจะเขียนบรรทัดใหม่ 1 บรรทัด ไม่ลบของเก่า
-- จึงย้อนดูได้เสมอว่าใครทำอะไร เมื่อไร และเงินไปถึงใครเท่าไร
CREATE TABLE IF NOT EXISTS order_events (
  id             serial PRIMARY KEY,
  order_id       integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status         text NOT NULL,     -- สถานะหลังเหตุการณ์นี้
  title          text NOT NULL,     -- หัวข้อสั้น ๆ เช่น "ร้านเริ่มพิมพ์ และปลดล็อกงวดแรก ฿92"
  note           text NOT NULL DEFAULT '',
  actor_user_id  integer REFERENCES users(id) ON DELETE SET NULL,  -- ใครเป็นคนกด
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_events_order_idx ON order_events (order_id, created_at);

-- =============================================================================
-- การชำระเงินด้วย QR พร้อมเพย์ (server/payments.js)
-- -----------------------------------------------------------------------------
-- ปัญหา: ลูกค้าหลายคนโอนเข้าบัญชีกลางบัญชีเดียวกัน ถ้ายอดเท่ากัน (เช่น ฿350 ทั้งคู่) จะแยกไม่ออกว่าเงินก้อนไหนของใคร
-- วิธีแก้ "ล็อกเศษสตางค์": ให้แต่ละออเดอร์โอนยอดไม่ซ้ำกัน เช่น 350.14 กับ 350.67
--   locked_amount   ยอดที่ต้องโอนจริง (ยอดออเดอร์ + เศษ .01–.99 ที่ยังไม่มีใครใช้)
--   qr_expires_at   QR ใช้ได้ถึงเมื่อไร (15 นาที) — เลยเวลาแล้วเศษนี้จะถูกคืนเข้ากองกลางให้ออเดอร์อื่นใช้ได้
-- =============================================================================
ALTER TABLE orders ADD COLUMN IF NOT EXISTS locked_amount numeric(10,2);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS qr_created_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS qr_expires_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_amount   numeric(10,2);   -- ยอดที่ลูกค้าโอนจริง (ตามสลิป)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_at       timestamptz;
-- กฎเหล็ก: ยอดที่ล็อกไว้ ห้ามซ้ำกันเด็ดขาด (ถ้า 2 คำขอสุ่มได้เลขเดียวกันพร้อมกัน ฐานข้อมูลจะปฏิเสธคำขอที่ช้ากว่า แล้วระบบสุ่มใหม่)
CREATE UNIQUE INDEX IF NOT EXISTS orders_locked_amount_idx ON orders (locked_amount) WHERE locked_amount IS NOT NULL;
-- หมดเวลาชำระ 15 นาที (server/order-expiration.js): Soft-Cancel ไม่ลบแถว
--   last_locked_amount  ยอดที่เคยล็อกไว้ (ไว้ตรวจเมื่อลูกค้าโอนมาช้า หลังคืนเศษสตางค์เข้ากองกลางแล้ว)
--   cancel_reason       เหตุผลที่ยกเลิก เช่น 'PAYMENT_TIMEOUT'
ALTER TABLE orders ADD COLUMN IF NOT EXISTS last_locked_amount numeric(10,2);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancel_reason      text;
CREATE INDEX IF NOT EXISTS orders_pending_expiry_idx ON orders (qr_expires_at) WHERE status = 'awaiting_payment' AND qr_expires_at IS NOT NULL;

-- สลิปที่ใช้ไปแล้ว: สลิปใบเดียวใช้จ่ายได้ครั้งเดียว (กันเอาสลิปเก่ามาใช้ซ้ำ)
CREATE TABLE IF NOT EXISTS payment_slips (
  id             serial PRIMARY KEY,
  order_id       integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  trans_ref      text NOT NULL UNIQUE,        -- เลขอ้างอิงรายการโอนจากธนาคาร (ห้ามซ้ำ)
  image_sha256   text NOT NULL UNIQUE,        -- ลายนิ้วมือของไฟล์รูปสลิป (รูปเดิมส่งซ้ำไม่ได้)
  amount         numeric(10,2) NOT NULL,
  provider       text NOT NULL,               -- slipok / easyslip
  receiver_name  text NOT NULL DEFAULT '',
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- =============================================================================
-- หลังบ้านร้านพิมพ์: แพ็กเกจ (Subscription) + เครื่องพิมพ์ + ม้วนเส้น + งานเสีย + กระเป๋าค่าส่ง
-- -----------------------------------------------------------------------------
-- ข้อมูลที่ "ทุกร้านมีเหมือนกัน" เก็บเป็นคอลัมน์ปกติ (ค้นหา/รวมยอดด้วย SQL ได้ง่าย)
-- ข้อมูลที่ "แต่ละร้านมีไม่เท่ากัน" เก็บเป็น JSONB (กล่องที่ยัดรายการยาวเท่าไรก็ได้):
--   shops.printers           เครื่องพิมพ์ของร้าน: ร้าน A มี 1 เครื่อง ร้าน B มี 5 เครื่อง แต่ละเครื่องมีคิวงานยาวไม่เท่ากัน
--   shop_materials.details   รายละเอียดเส้น: ยี่ห้อ อุณหภูมิ และ "ม้วน" แต่ละม้วน (บางสีมี 1 ม้วน บางสีมี 6 ม้วน)
-- =============================================================================

-- แพ็กเกจ: saas_plan = แพ็กเกจที่ซื้อ / plan_expires_at = ใช้ได้ถึงวันไหน
--   (NULL = ไม่มีวันหมดอายุ ใช้กับร้านตัวอย่าง / หมดอายุแล้ว ระบบถือว่าเป็น free อัตโนมัติ — ดู server/plans.js)
ALTER TABLE shops ADD COLUMN IF NOT EXISTS plan_expires_at timestamptz;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS shipping_wallet_thb numeric(10,2) NOT NULL DEFAULT 0;   -- เงินในกระเป๋าค่าส่ง
-- settings = ตั้งค่าเพิ่มเติมของร้าน เช่น { custom_domain, legal_name, tax_id, address } (ใช้ออกเอกสาร / ผูกโดเมน)
ALTER TABLE shops ADD COLUMN IF NOT EXISTS settings jsonb NOT NULL DEFAULT '{}'::jsonb;
-- ai_summary = สรุปล่าสุดจาก Gemini { at, bullets: [...], source } เก็บไว้ ไม่ต้องเรียก AI ทุกครั้งที่เปิดหน้า
ALTER TABLE shops ADD COLUMN IF NOT EXISTS ai_summary jsonb;

-- เครื่องพิมพ์ (JSONB array) ตัวอย่าง:
--   [{ "id": "P1", "name": "เครื่อง 1", "model": "Bambu Lab A1", "x": 256, "y": 256, "z": 256,
--      "loaded": { "material": "PLA", "color": "ขาวด้าน" },        ← เส้นที่ใส่อยู่ในเครื่องตอนนี้
--      "queue": ["ORD-202612-0004", "ORD-202612-0003"] }]          ← คิวงานของเครื่องนี้ (เรียงตามลำดับพิมพ์)
ALTER TABLE shops ADD COLUMN IF NOT EXISTS printers jsonb NOT NULL DEFAULT '[]'::jsonb;
-- ร้านเดิมที่ยังไม่มีรายการเครื่อง: ย้ายเครื่องเดียวจากช่อง printer เดิมมาเป็นเครื่องแรก
UPDATE shops SET printers = jsonb_build_array(printer || jsonb_build_object('id', 'P1', 'name', 'เครื่อง 1', 'loaded', NULL, 'queue', '[]'::jsonb))
 WHERE printers = '[]'::jsonb;

-- รายละเอียดเส้น (JSONB object) ตัวอย่าง:
--   { "brand": "eSUN", "nozzle_c": 220, "bed_c": 60,
--     "spools": [{ "id": "S1", "grams": 1000, "added_at": "2026-12-01T..." }, ...] }   ← ม้วนที่เติมเข้ามาแต่ละครั้ง
-- (ยอดคงเหลือจริงยังอยู่ที่ stock_remaining_grams เพื่อให้การตัดสต็อกตอนรับงานเป็น SQL ธรรมดาที่ปลอดภัย)
ALTER TABLE shop_materials ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb;

-- งานพิมพ์เสีย: ร้านบันทึกเมื่อพิมพ์พัง ระบบหักเส้นออกจากสต็อกและนำไปสรุปสาเหตุ
CREATE TABLE IF NOT EXISTS shop_failures (
  id             serial PRIMARY KEY,
  shop_code      text NOT NULL REFERENCES shops(shop_code) ON DELETE CASCADE,
  order_id       integer REFERENCES orders(id) ON DELETE SET NULL,   -- เสียจากงานไหน (ไม่ระบุก็ได้)
  material_type  text NOT NULL,
  color_name     text NOT NULL,
  grams          integer NOT NULL CHECK (grams > 0),
  reason         text NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shop_failures_shop_idx ON shop_failures (shop_code, created_at);

-- สมุดบัญชีกระเป๋าค่าส่ง: ทุกการเติม (+) และหัก (−) ถูกจดไว้ ตรวจย้อนหลังได้ว่ายอดมาจากไหน
CREATE TABLE IF NOT EXISTS shop_wallet_tx (
  id          serial PRIMARY KEY,
  shop_code   text NOT NULL REFERENCES shops(shop_code) ON DELETE CASCADE,
  amount_thb  numeric(10,2) NOT NULL,          -- + เติมเงิน / − ค่าใบปะหน้า
  kind        text NOT NULL CHECK (kind IN ('topup', 'label', 'refund')),
  order_id    integer REFERENCES orders(id) ON DELETE SET NULL,
  note        text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shop_wallet_tx_shop_idx ON shop_wallet_tx (shop_code, created_at);

-- การจ่ายเงินของ "ร้าน" ให้ CraftNull (ค่าแพ็กเกจรายเดือน / เติมกระเป๋าค่าส่ง)
-- ใช้ระบบ QR + ล็อกเศษสตางค์ + ตรวจสลิป ตัวเดียวกับคำสั่งซื้อของลูกค้า (server/payments.js)
CREATE TABLE IF NOT EXISTS shop_payments (
  id             serial PRIMARY KEY,
  payment_code   text NOT NULL UNIQUE,          -- เช่น PAY-7K2Q9M
  shop_code      text NOT NULL REFERENCES shops(shop_code) ON DELETE CASCADE,
  purpose        text NOT NULL CHECK (purpose IN ('plan_starter', 'plan_pro_studio', 'wallet')),
  amount_thb     numeric(10,2) NOT NULL,
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'cancelled')),
  locked_amount  numeric(10,2),
  qr_created_at  timestamptz,
  qr_expires_at  timestamptz,
  paid_amount    numeric(10,2),
  paid_at        timestamptz,
  created_by     integer REFERENCES users(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS shop_payments_locked_idx ON shop_payments (locked_amount) WHERE locked_amount IS NOT NULL;
CREATE INDEX IF NOT EXISTS shop_payments_shop_idx ON shop_payments (shop_code, created_at);

-- สลิปหนึ่งใบเป็นของ "คำสั่งซื้อ" หรือ "การจ่ายของร้าน" อย่างใดอย่างหนึ่ง
ALTER TABLE payment_slips ALTER COLUMN order_id DROP NOT NULL;
ALTER TABLE payment_slips ADD COLUMN IF NOT EXISTS shop_payment_id integer REFERENCES shop_payments(id) ON DELETE CASCADE;


-- ── เขต/อำเภอของร้าน (แสดงคู่กับจังหวัด และใช้หาตำแหน่งบน Google Maps) ─────────────────────────
-- ร้านที่ตั้งเป็น "แสดงเขต/อำเภอ" ลูกค้าเห็นถึงระดับเขต / "แสดงที่อยู่เต็ม" เห็นถึงซอย / "ซ่อน" ไม่เห็นอะไรเลย
ALTER TABLE shops ADD COLUMN IF NOT EXISTS district text NOT NULL DEFAULT '';
UPDATE shops SET district = substring(full_address from '((?:เขต|อำเภอ|อ\.)\s*[^ ,]+)')
 WHERE district = '' AND full_address ~ '(เขต|อำเภอ|อ\.)';

-- ── ลบร้านจำลองที่ไม่มีบัญชีผู้ใช้จริงเป็นเจ้าของ ───────────────────────────────────────────
-- (ร้านตัวอย่างชุดเก่าที่เคย seed ไว้) พร้อมคำสั่งซื้อตัวอย่างที่ผูกกับร้านเหล่านั้น
-- สต็อก ผลงาน กระเป๋าเงิน ประวัติเครื่องเสีย ถูกลบตามด้วย ON DELETE CASCADE
-- [RULE] ครั้งเดียวตอนย้ายโครงสร้าง (ขณะ shops.user_id ยังว่างได้) — หลังจากนั้นไม่ลบร้าน/คำสั่งซื้อจริงอีก
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'shops'
              AND column_name = 'user_id' AND is_nullable = 'YES') THEN
    DELETE FROM orders WHERE shop_code IN (SELECT shop_code FROM shops WHERE user_id IS NULL);
    DELETE FROM shops WHERE user_id IS NULL;
  END IF;
END $$;
ALTER TABLE shops ALTER COLUMN user_id SET NOT NULL;


-- ── ไฟล์โมเดล 3 มิติของผลงาน (ไม่บังคับ) ──────────────────────────────────────────────
-- ไฟล์ต้นฉบับอยู่ในตาราง model_files ซึ่ง "ไม่มีเส้นทางสาธารณะ" ให้ดาวน์โหลด (Private Storage)
--   model_file_url       ที่เก็บไฟล์ภายใน เช่น private://model-files/12 (ไม่ใช่ลิงก์เว็บ เปิดจากเบราว์เซอร์ไม่ได้)
--   model_file_format    stl / 3mf / obj / step
--   allow_external_print true = ร้านเจ้าของแบบอนุญาตให้ร้านอื่นพิมพ์ได้เลย / false (ค่าเริ่มต้น) = ต้องขออนุญาตก่อน
-- หน้าเว็บดูโมเดลได้จาก "เมชสำหรับแสดงผล" (preview) ที่แปลงแล้วเท่านั้น ไม่ใช่ไฟล์ต้นฉบับ
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS model_file_url text;
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS model_file_format text;
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS allow_external_print boolean NOT NULL DEFAULT false;
-- รูปผลงานในคลังไฟล์บนดิสก์ (server/media.js) เช่น /api/media/public/portfolio/2026/12/<uuid>.webp — ใช้แทน image_id สำหรับรูปใหม่
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS image_path text;
ALTER TABLE showcase_items DROP CONSTRAINT IF EXISTS showcase_items_model_format_check;
ALTER TABLE showcase_items ADD CONSTRAINT showcase_items_model_format_check
  CHECK (model_file_format IS NULL OR model_file_format IN ('stl', '3mf', 'obj', 'step'));
CREATE TABLE IF NOT EXISTS model_files (
  showcase_id   integer PRIMARY KEY REFERENCES showcase_items(showcase_id) ON DELETE CASCADE,  -- ลบผลงาน = ลบไฟล์ตาม
  format        text NOT NULL,
  original      bytea NOT NULL,          -- ไฟล์ต้นฉบับ (เฉพาะเจ้าของร้านดาวน์โหลดได้)
  byte_size     integer NOT NULL,
  preview       bytea,                   -- เมชแสดงผลแบบบีบอัด (CNM1) ที่หน้าเว็บใช้หมุนดู
  preview_size  integer,
  metrics       jsonb,                   -- { dims: {x,y,z} mm, volume mm³, area mm², tris }
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ── คำขออนุญาตโอนสิทธิ์การพิมพ์ (ลูกค้าอยากพิมพ์ผลงานของร้าน A กับร้าน B) ────────────────────────
-- PENDING = รอร้านต้นทางตอบ / APPROVED = ลูกค้าสั่งกับร้านปลายทางได้ / REJECTED = ร้านต้นทางปฏิเสธ
CREATE TABLE IF NOT EXISTS print_transfer_requests (
  id                serial PRIMARY KEY,
  showcase_id       integer NOT NULL REFERENCES showcase_items(showcase_id) ON DELETE CASCADE,
  source_shop_code  text NOT NULL REFERENCES shops(shop_code) ON DELETE CASCADE,   -- ร้านเจ้าของแบบ
  target_shop_code  text NOT NULL REFERENCES shops(shop_code) ON DELETE CASCADE,   -- ร้านที่ลูกค้าอยากให้พิมพ์
  buyer_id          integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason            text NOT NULL DEFAULT '',
  buyer_province    text NOT NULL DEFAULT '',
  auto_picked       boolean NOT NULL DEFAULT false,   -- true = ระบบเลือกร้านที่ใกล้ที่สุดให้
  status            text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  decided_at        timestamptz,
  buyer_seen_at     timestamptz,                      -- ลูกค้าเห็นผลการตัดสินแล้วหรือยัง (ใช้แจ้งเตือน)
  created_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (source_shop_code <> target_shop_code)
);
CREATE INDEX IF NOT EXISTS ptr_source_idx ON print_transfer_requests (source_shop_code, status);
CREATE INDEX IF NOT EXISTS ptr_buyer_idx ON print_transfer_requests (buyer_id);
CREATE UNIQUE INDEX IF NOT EXISTS ptr_one_pending_idx ON print_transfer_requests (showcase_id, buyer_id) WHERE status = 'PENDING';

-- ออเดอร์ที่มาจากผลงาน: ผลงานไหน / ใช้คำขออนุญาตใบไหน / ร้านได้ไฟล์แบบไหน
--   file_access: customer_file = ไฟล์ของลูกค้าเอง / source_shop = ร้านเจ้าของแบบพิมพ์เอง
--                cloud_gcode   = ร้านปลายทางได้แค่ G-code ที่สไลซ์บนคลาวด์ ไม่ได้ไฟล์ต้นฉบับ
ALTER TABLE orders ADD COLUMN IF NOT EXISTS portfolio_id integer REFERENCES showcase_items(showcase_id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS transfer_request_id integer REFERENCES print_transfer_requests(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS file_access text NOT NULL DEFAULT 'customer_file';

-- ── ลืมรหัสผ่าน: ลิงก์ตั้งรหัสใหม่ที่ส่งทางอีเมล (server/passwordReset.js) ─────────────
-- เก็บแค่ "ลายนิ้วมือ" (sha256) ของรหัสในลิงก์ ไม่เก็บรหัสจริง ใช้ได้ครั้งเดียว อายุ 30 นาที
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash  text PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS password_resets_user_idx ON password_resets (user_id);

-- ── ใบเสนอราคาที่ลูกค้าออกเองจากหน้า /quote (ร้านแพ็กเกจ Starter ขึ้นไป) — server/taxdocs.js ─────
-- token_hash = ลายนิ้วมือของรหัสลับในลิงก์เปิดเอกสาร (ลูกค้าไม่ต้องล็อกอินก็ออกใบเสนอราคาได้)
CREATE TABLE IF NOT EXISTS quotations (
  id            serial PRIMARY KEY,
  quote_no      text UNIQUE,                               -- QT-ปีเดือน-เลขลำดับ เช่น QT-202612-0003
  token_hash    text NOT NULL,
  shop_code     text NOT NULL REFERENCES shops(shop_code) ON DELETE CASCADE,
  buyer_id      integer REFERENCES users(id) ON DELETE SET NULL,
  contact_name  text NOT NULL,
  company       text NOT NULL DEFAULT '',
  spec          jsonb NOT NULL,                            -- ไฟล์ วัสดุ สี ความละเอียด ขนาด น้ำหนัก เวลา จำนวน
  total_thb     numeric(12,2) NOT NULL,
  valid_until   date NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ── คำขอใบเสร็จรับเงิน / ใบกำกับภาษี ของคำสั่งซื้อ (1 ใบต่อคำสั่งซื้อ) ─────────────────────
-- RECEIPT = ใบเสร็จรับเงินในนามแพลตฟอร์ม (ตัวแทนรับพักเงินกลาง) / TAX_INVOICE = ใบกำกับภาษีเต็มรูป 7% ในนามร้าน (ร้านจด VAT)
-- PENDING_PAYMENT → ISSUED (ตรวจสลิปผ่าน = PAID) / CANCELLED (ยกเลิกคำสั่งซื้อ)
CREATE TABLE IF NOT EXISTS order_tax_invoices (
  id            serial PRIMARY KEY,
  order_id      integer NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  doc_type      text NOT NULL CHECK (doc_type IN ('RECEIPT', 'TAX_INVOICE')),
  issuer        text NOT NULL CHECK (issuer IN ('PLATFORM', 'SHOP')),
  buyer_kind    text NOT NULL DEFAULT 'person' CHECK (buyer_kind IN ('person', 'company')),
  buyer_name    text NOT NULL,
  branch        text NOT NULL DEFAULT '',
  tax_id        text NOT NULL DEFAULT '',
  address       text NOT NULL DEFAULT '',
  email         text NOT NULL,
  status        text NOT NULL DEFAULT 'PENDING_PAYMENT' CHECK (status IN ('PENDING_PAYMENT', 'ISSUED', 'CANCELLED')),
  doc_no        text UNIQUE,                               -- RC-/TX-ปีเดือน-เลขลำดับ (ได้ตอนออกเอกสาร)
  vat_thb       numeric(12,2) NOT NULL DEFAULT 0,
  seller        jsonb,                                     -- ชื่อ/ที่อยู่/เลขภาษีผู้ออก ณ วันที่ออก (ร้านแก้ข้อมูลทีหลัง เอกสารเดิมไม่เปลี่ยน)
  issued_at     timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);


-- ── ไฟล์ 3 มิติต้นฉบับของคำสั่งซื้อ (server/orderFiles.js) ──────────────────────────────
-- ผู้ซื้ออัปโหลดตอนสร้างคำสั่งซื้อ (หน้า /checkout) / ร้านที่รับงานดาวน์โหลดไปสไลซ์เองได้หลังชำระเงินแล้วเท่านั้น
-- ไม่มีลิงก์สาธารณะ: ไฟล์ออกจากระบบได้ทาง GET /api/orders/:code/download-model ทางเดียว
CREATE TABLE IF NOT EXISTS order_files (
  id          serial PRIMARY KEY,
  order_id    integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  name        text NOT NULL,
  format      text NOT NULL CHECK (format IN ('stl', '3mf', 'obj', 'step')),
  original    bytea NOT NULL,
  byte_size   integer NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_files_order_idx ON order_files (order_id);

-- บันทึกทุกครั้งที่มีการดาวน์โหลดไฟล์ต้นฉบับ (ใคร ร้านไหน ไฟล์ไหน IP เวลา) เพื่อตรวจสอบย้อนหลัง
CREATE TABLE IF NOT EXISTS order_download_logs (
  id          serial PRIMARY KEY,
  order_id    integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  user_id     integer REFERENCES users(id) ON DELETE SET NULL,
  shop_code   text NOT NULL,
  file_ids    integer[] NOT NULL DEFAULT '{}',
  file_name   text NOT NULL DEFAULT '',
  source      text NOT NULL DEFAULT 'order',     -- order = ไฟล์ที่ลูกค้าแนบ / portfolio = ไฟล์ผลงานของร้านเอง
  ip          text NOT NULL DEFAULT '',
  user_agent  text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_download_logs_order_idx ON order_download_logs (order_id, created_at DESC);

-- =============================================================================
-- ที่อยู่แบบละเอียด • ร้านแนะนำ • การจัดส่ง 2 วิธี • รีวิวร้าน (server/recommend.js, server/reviews.js)
-- =============================================================================

-- ── จังหวัดของไทย 77 จังหวัด (server/db.js คัดลอกจาก src/lib/thai.js ลงตารางนี้ทุกครั้งที่เปิด) ──────
CREATE TABLE IF NOT EXISTS th_provinces (
  code     text PRIMARY KEY,          -- รหัสจังหวัดกรมการปกครอง 10 = กรุงเทพมหานคร
  name     text NOT NULL UNIQUE,
  region   text NOT NULL,             -- C / E / N / NE / W / S (ใช้แบ่งโซนค่าขนส่ง)
  lat      numeric(8,5) NOT NULL,     -- พิกัดตัวเมือง (โดยประมาณ)
  lon      numeric(8,5) NOT NULL,
  aliases  text[] NOT NULL DEFAULT '{}'   -- ชื่อย่อ เช่น กทม / อยุธยา / โคราช
);

-- หาจังหวัดจากชื่อที่พิมพ์มา (ตัด "จังหวัด"/"จ." ออก รับชื่อย่อได้)
CREATE OR REPLACE FUNCTION th_province_of(txt text) RETURNS th_provinces LANGUAGE sql STABLE AS $$
  SELECT p.* FROM th_provinces p
   WHERE p.name = trim(regexp_replace(coalesce(txt, ''), '^\s*จ(ังหวัด|\.)\s*', ''))
      OR trim(regexp_replace(coalesce(txt, ''), '^\s*จ(ังหวัด|\.)\s*', '')) = ANY (p.aliases)
   LIMIT 1
$$;

-- ── ร้าน: ที่ตั้งแบบมีโครงสร้าง + การจัดส่ง + สถิติคุณภาพ (คำนวณจากข้อมูลจริงโดย refresh_shop_stats) ──
ALTER TABLE shops ADD COLUMN IF NOT EXISTS province_code          text;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS province_name          text;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS district_name          text;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS allow_courier_delivery boolean NOT NULL DEFAULT true;    -- ส่งผ่านบริษัทขนส่ง
ALTER TABLE shops ADD COLUMN IF NOT EXISTS allow_dropoff_pickup   boolean NOT NULL DEFAULT false;   -- ลูกค้านัดรับเอง
ALTER TABLE shops ADD COLUMN IF NOT EXISTS dropoff_fee_thb        numeric(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS dropoff_instructions   text NOT NULL DEFAULT '';          -- จุดนัดรับ / เวลานัด
ALTER TABLE shops ADD COLUMN IF NOT EXISTS rating_avg             numeric(3,2) NOT NULL DEFAULT 0;   -- ดาวเฉลี่ย (จาก shop_reviews)
ALTER TABLE shops ADD COLUMN IF NOT EXISTS rating_count           integer NOT NULL DEFAULT 0;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS on_time_delivery_rate  numeric(5,2);   -- % ส่งตรงเวลา (null = ยังไม่มีรีวิว)
ALTER TABLE shops ADD COLUMN IF NOT EXISTS print_defect_rate      numeric(5,2);   -- % งานพิมพ์เสีย 90 วันล่าสุด (null = ยังไม่มีงาน)
ALTER TABLE shops DROP CONSTRAINT IF EXISTS shops_dropoff_fee_check;
ALTER TABLE shops ADD CONSTRAINT shops_dropoff_fee_check CHECK (dropoff_fee_thb >= 0 AND dropoff_fee_thb <= 5000);
ALTER TABLE shops DROP CONSTRAINT IF EXISTS shops_delivery_check;
ALTER TABLE shops ADD CONSTRAINT shops_delivery_check CHECK (allow_courier_delivery OR allow_dropoff_pickup);   -- ต้องเปิดอย่างน้อย 1 วิธี
-- เวลาเตรียมงานและการจัดส่งต่อ 1 ออเดอร์ (ทุกแพ็กเกจ) — ใช้คิดวันพร้อมส่ง / วันถึงมือ (src/lib/ship-date.js)
ALTER TABLE shops ADD COLUMN IF NOT EXISTS order_handling_hours   integer NOT NULL DEFAULT 24;   -- สไลซ์ / เก็บฐานพิมพ์ / แกะซัพพอร์ต / ถ่าย QC / แพ็ก
ALTER TABLE shops ADD COLUMN IF NOT EXISTS daily_cutoff_hour      integer NOT NULL DEFAULT 14;   -- เวลาตัดรอบส่งพัสดุประจำวัน (14 = 14:00 น.)
ALTER TABLE shops ADD COLUMN IF NOT EXISTS working_days           text[] NOT NULL DEFAULT ARRAY['MON','TUE','WED','THU','FRI','SAT'];
ALTER TABLE shops DROP CONSTRAINT IF EXISTS shops_handling_check;
ALTER TABLE shops ADD CONSTRAINT shops_handling_check CHECK (order_handling_hours BETWEEN 1 AND 168 AND daily_cutoff_hour BETWEEN 0 AND 23
  AND cardinality(working_days) >= 1 AND working_days <@ ARRAY['SUN','MON','TUE','WED','THU','FRI','SAT']);

-- ── ที่อยู่แบบละเอียด (ของผู้ใช้ หรือ ของร้าน) ─────────────────────────────────────────────
-- latitude/longitude = พิกัดตัวจังหวัด (โดยประมาณ) ใช้คิดระยะทางระหว่างร้านกับลูกค้า
CREATE TABLE IF NOT EXISTS addresses (
  id                serial PRIMARY KEY,
  user_id           integer REFERENCES users(id) ON DELETE CASCADE,
  shop_code         text REFERENCES shops(shop_code) ON DELETE CASCADE,
  label             text NOT NULL DEFAULT 'บ้าน',
  recipient_name    text NOT NULL DEFAULT '',
  phone             text NOT NULL DEFAULT '',
  address_line      text NOT NULL DEFAULT '',     -- บ้านเลขที่ หมู่บ้าน ซอย ถนน
  subdistrict_name  text NOT NULL DEFAULT '',     -- แขวง / ตำบล
  district_name     text NOT NULL DEFAULT '',     -- เขต / อำเภอ
  province_code     text REFERENCES th_provinces(code),
  province_name     text NOT NULL DEFAULT '',
  postal_code       text NOT NULL DEFAULT '' CHECK (postal_code = '' OR postal_code ~ '^[1-9][0-9]{4}$'),
  latitude          numeric(8,5),
  longitude         numeric(8,5),
  is_default        boolean NOT NULL DEFAULT true,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CHECK ((user_id IS NOT NULL) <> (shop_code IS NOT NULL))   -- เป็นของผู้ใช้ หรือ ของร้าน อย่างใดอย่างหนึ่ง
);
CREATE UNIQUE INDEX IF NOT EXISTS addresses_user_default_idx ON addresses (user_id) WHERE user_id IS NOT NULL AND is_default;
CREATE UNIQUE INDEX IF NOT EXISTS addresses_shop_idx ON addresses (shop_code) WHERE shop_code IS NOT NULL;

-- ร้านแก้จังหวัด/อำเภอ → เติมรหัสจังหวัด ชื่อมาตรฐาน และที่อยู่ในตาราง addresses ให้อัตโนมัติ
CREATE OR REPLACE FUNCTION shops_sync_location() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p th_provinces;
BEGIN
  p := th_province_of(NEW.province);
  NEW.province_code := p.code;
  NEW.province_name := coalesce(p.name, NEW.province);
  NEW.district_name := nullif(trim(NEW.district), '');
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS shops_sync_location_trg ON shops;
CREATE TRIGGER shops_sync_location_trg BEFORE INSERT OR UPDATE OF province, district ON shops
  FOR EACH ROW EXECUTE FUNCTION shops_sync_location();

CREATE OR REPLACE FUNCTION shops_sync_address() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p th_provinces;
BEGIN
  SELECT * INTO p FROM th_provinces WHERE code = NEW.province_code;
  INSERT INTO addresses (shop_code, address_type, label, recipient_name, address_line, district_name, province_code, province_name, latitude, longitude)
  VALUES (NEW.shop_code, 'SHOP', 'ร้าน', NEW.shop_name, NEW.full_address, coalesce(NEW.district_name, ''), NEW.province_code, coalesce(NEW.province_name, ''), p.lat, p.lon)
  ON CONFLICT (shop_code) WHERE shop_code IS NOT NULL DO UPDATE SET
    recipient_name = EXCLUDED.recipient_name, address_line = EXCLUDED.address_line, district_name = EXCLUDED.district_name,
    province_code = EXCLUDED.province_code, province_name = EXCLUDED.province_name,
    latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude, updated_at = now();
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS shops_sync_address_trg ON shops;
CREATE TRIGGER shops_sync_address_trg AFTER INSERT OR UPDATE OF province, district, full_address, shop_name ON shops
  FOR EACH ROW EXECUTE FUNCTION shops_sync_address();

-- ── คำสั่งซื้อ: วิธีจัดส่ง + ค่าส่ง (total_thb = ค่าพิมพ์ + ค่าส่ง) ───────────────────────────
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_method    text NOT NULL DEFAULT 'courier';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_fee_thb   numeric(10,2) NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS ship_province_code text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS ship_detail        jsonb;   -- ที่อยู่แบบมีโครงสร้าง ณ วันสั่ง
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_delivery_method_check;
ALTER TABLE orders ADD CONSTRAINT orders_delivery_method_check CHECK (delivery_method IN ('courier', 'dropoff'));

-- ── รีวิวร้าน: 1 รีวิวต่อ 1 คำสั่งซื้อ หลังได้รับของแล้ว (completed_paid_100) ────────────────
CREATE TABLE IF NOT EXISTS shop_reviews (
  id               serial PRIMARY KEY,
  order_id         integer NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  shop_code        text NOT NULL REFERENCES shops(shop_code) ON DELETE CASCADE,
  buyer_id         integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating_quality   smallint NOT NULL CHECK (rating_quality BETWEEN 1 AND 5),    -- คุณภาพงานพิมพ์
  rating_accuracy  smallint NOT NULL CHECK (rating_accuracy BETWEEN 1 AND 5),   -- ขนาดตรงสเปก
  rating_on_time   smallint NOT NULL CHECK (rating_on_time BETWEEN 1 AND 5),    -- ส่งตรงเวลา
  rating           numeric(3,2) GENERATED ALWAYS AS (round((rating_quality + rating_accuracy + rating_on_time) / 3.0, 2)) STORED,
  comment          text NOT NULL DEFAULT '',
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shop_reviews_shop_idx ON shop_reviews (shop_code, created_at DESC);

-- รูปประกอบรีวิว (สูงสุด 3 รูป ตรวจที่ server/reviews.js) ใช้ตาราง images เดิม
CREATE TABLE IF NOT EXISTS review_photos (
  review_id  integer NOT NULL REFERENCES shop_reviews(id) ON DELETE CASCADE,
  image_id   integer NOT NULL REFERENCES images(id) ON DELETE CASCADE,
  position   smallint NOT NULL DEFAULT 0,
  PRIMARY KEY (review_id, image_id)
);

-- ── Super Admin / ร้านทดสอบ / ออเดอร์ทดลอง (server/admin.js) ───────────────────────────────
--   users.role = 'SUPER_ADMIN'      ผู้ดูแลสูงสุด ตั้งจาก .env (SUPER_ADMIN_EMAIL) ทุกครั้งที่เปิดเซิร์ฟเวอร์ (server/db.js)
--   users.admin_master_pin_hash     ลายนิ้วมือของ PIN ผู้ดูแล (SUPER_ADMIN_PIN) แบบ scrypt — ใช้ยืนยันตัวตนซ้ำ (Sudo)
--   shops.is_sandbox                ร้านทดสอบ ADMIN-SANDBOX: ซ่อนจากลูกค้าทุกหน้า ใช้รับออเดอร์ทดลองของผู้ดูแล
--   orders.is_test_order            ออเดอร์ทดลอง: ยอด 0 บาท ไม่ผ่าน QR/สลิป ไม่นับในยอดขาย สถิติร้าน และบัญชีรับเงินของร้าน
ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_master_pin_hash text;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS is_sandbox boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS is_test_order boolean NOT NULL DEFAULT false;
-- ยอดเงินต้องมากกว่า 0 ยกเว้นออเดอร์ทดลอง (ยอด 0 ได้)
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_total_thb_check;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_total_check;
ALTER TABLE orders ADD CONSTRAINT orders_total_check CHECK (total_thb > 0 OR (is_test_order AND total_thb = 0));
CREATE INDEX IF NOT EXISTS orders_test_idx ON orders (is_test_order) WHERE is_test_order;

-- สมุดบันทึกการกระทำของผู้ดูแล: ทุกการแก้ข้อมูลผ่าน /admin/database, การยืนยันตัวตน และออเดอร์ทดลอง
-- เขียนเพิ่มอย่างเดียว (หน้า /admin/database แก้/ลบตารางนี้ไม่ได้)
CREATE TABLE IF NOT EXISTS admin_audit_logs (
  log_id        serial PRIMARY KEY,
  admin_id      integer REFERENCES users(id) ON DELETE SET NULL,
  action_type   text NOT NULL,             -- UPDATE_ROW / SUDO_OK / SUDO_FAIL / LOCK / TEST_ORDER
  target_table  text,
  target_id     text,
  old_data      jsonb,
  new_data      jsonb,
  ip_address    text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_audit_logs_time_idx ON admin_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS admin_audit_logs_admin_idx ON admin_audit_logs (admin_id, action_type, created_at DESC);

-- สิทธิ์ Sudo: ทุกครั้งที่ใส่ PIN ถูก ได้ 1 ใบ อายุ 15 นาที (คุกกี้ craftnull_sudo_token เก็บตัวจริง ที่นี่เก็บแค่ sha256)
--   ใช้ "ดูข้อมูล" ได้จนหมดอายุ / ใช้ "แก้ข้อมูล หรือสั่งออเดอร์ทดลอง" ได้ครั้งเดียว (write_used_at) แล้วต้องใส่ PIN ใหม่
CREATE TABLE IF NOT EXISTS admin_sudo_tokens (
  token_hash     text PRIMARY KEY,
  admin_id       integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at     timestamptz NOT NULL,
  write_used_at  timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- ── คำนวณสถิติร้านใหม่จากข้อมูลจริง (เรียกอัตโนมัติจาก trigger ด้านล่าง) ───────────────────
--   rating_avg / rating_count     จากรีวิวทั้งหมด
--   on_time_delivery_rate         % รีวิวที่ให้ "ส่งตรงเวลา" 4 ดาวขึ้นไป
--   print_defect_rate             งานพิมพ์เสีย ÷ (งานเสีย + งานสำเร็จ) ใน 90 วันล่าสุด
--   jobs_done                     จำนวนคำสั่งซื้อที่ลูกค้ายืนยันรับของแล้ว
CREATE OR REPLACE FUNCTION refresh_shop_stats(code text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE n int; avg_r numeric; on_t numeric; fails int; done90 int; done_all int;
BEGIN
  SELECT count(*), avg(rating), 100.0 * count(*) FILTER (WHERE rating_on_time >= 4) / nullif(count(*), 0)
    INTO n, avg_r, on_t FROM shop_reviews r WHERE r.shop_code = code
     AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.id = r.order_id AND o.is_test_order);
  SELECT count(*) INTO fails FROM shop_failures WHERE shop_code = code AND created_at > now() - interval '90 days';
  SELECT count(*) FILTER (WHERE updated_at > now() - interval '90 days'), count(*)
    INTO done90, done_all FROM orders WHERE shop_code = code AND status = 'completed_paid_100' AND NOT is_test_order;
  UPDATE shops SET
    rating_avg = round(coalesce(avg_r, 0), 2),
    rating_count = n,
    on_time_delivery_rate = round(on_t, 2),
    on_time_pct = round(coalesce(on_t, 0), 2),
    print_defect_rate = CASE WHEN fails + done90 = 0 THEN NULL ELSE round(100.0 * fails / (fails + done90), 2) END,
    jobs_done = done_all
  WHERE shop_code = code;
END $$;

CREATE OR REPLACE FUNCTION trg_refresh_shop_stats() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN PERFORM refresh_shop_stats(OLD.shop_code); END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') AND (TG_OP = 'INSERT' OR NEW.shop_code IS DISTINCT FROM OLD.shop_code) THEN PERFORM refresh_shop_stats(NEW.shop_code); END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS shop_reviews_stats_trg ON shop_reviews;
CREATE TRIGGER shop_reviews_stats_trg AFTER INSERT OR UPDATE OR DELETE ON shop_reviews FOR EACH ROW EXECUTE FUNCTION trg_refresh_shop_stats();
DROP TRIGGER IF EXISTS shop_failures_stats_trg ON shop_failures;
CREATE TRIGGER shop_failures_stats_trg AFTER INSERT OR UPDATE OR DELETE ON shop_failures FOR EACH ROW EXECUTE FUNCTION trg_refresh_shop_stats();
DROP TRIGGER IF EXISTS orders_stats_trg ON orders;
CREATE TRIGGER orders_stats_trg AFTER UPDATE OF status ON orders FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status AND (OLD.status = 'completed_paid_100' OR NEW.status = 'completed_paid_100'))
  EXECUTE FUNCTION trg_refresh_shop_stats();

-- ── ผลงานของร้าน: ดึงผ่าน INNER JOIN shops เสมอ (ร้านถูกลบ = ผลงานหายตาม ไม่มีข้อมูลลอย) ──
--   เดิมชื่อ view shop_products → เปลี่ยนเป็น shop_portfolio (ชื่อ shop_products ใช้กับตารางสินค้าขายหน้าร้านท้ายไฟล์)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_views WHERE viewname = 'shop_products') THEN DROP VIEW shop_products; END IF;
END $$;
DROP VIEW IF EXISTS shop_portfolio;
CREATE VIEW shop_portfolio AS
  SELECT si.*, s.shop_name, s.quality_tier, s.saas_plan, s.rating_avg, s.rating_count, s.province_name AS shop_province
    FROM showcase_items si INNER JOIN shops s ON s.shop_code = si.shop_code;

-- ============================================================================
-- AI ตรวจคุณภาพงานก่อนจัดส่ง (AI QC Gatekeeper) — server/qc.js
--   ร้านระดับ amateur ต้องมีผลตรวจล่าสุด = PASSED ก่อนกดส่งของ (orders.js action 'ship')
--   order_qc_logs   ผลตรวจแต่ละครั้ง (ตรวจซ้ำได้ ใช้แถวล่าสุด)
--   order_qc_photos รูปที่ร้านอัปโหลดในการตรวจครั้งนั้น (ตัวรูปอยู่ในตาราง images)
-- ============================================================================
CREATE TABLE IF NOT EXISTS order_qc_logs (
  id          serial PRIMARY KEY,
  order_id    integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  shop_code   text NOT NULL,
  status      text NOT NULL CHECK (status IN ('PASSED', 'FAILED')),
  confidence  numeric(5,2) NOT NULL CHECK (confidence BETWEEN 0 AND 100),   -- ความสมบูรณ์โครงสร้าง (%)
  reason      text NOT NULL DEFAULT '',
  provider    text NOT NULL DEFAULT 'demo' CHECK (provider IN ('demo', 'vision')),   -- demo = ผลจำลอง (เครื่องนักพัฒนา)
  photo_count smallint NOT NULL DEFAULT 0,
  checked_by  integer REFERENCES users(id),
  checked_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_qc_logs_order_idx ON order_qc_logs (order_id, checked_at DESC, id DESC);
-- AI QC ทั้งร้าน pro และ amateur + ชุดข้อมูลเทรน + คำร้องโต้แย้งผลของร้าน pro (server/qc.js, server/qc-appeal.js)
--   shop_tier          ระดับร้านตอนตรวจ (ไว้ดูย้อนหลัง แม้ร้านเปลี่ยนระดับภายหลัง)
--   dataset_weight     น้ำหนักตัวอย่างในชุดข้อมูลเทรน (pro 2.0 / amateur 1.0)
--   diagnostics        ตัวเลขวินิจฉัยจากบริการ AI: ความตรงตามแบบ %, ผิวงาน %, คุณภาพรูป, วิธีแก้ (remediation_th)
--   appeal_*           ร้าน pro ยื่นโต้แย้งผล FAILED ได้ — แอดมินตอบภายใน 3 ชม. (APPROVED = ปลดล็อกการจัดส่ง)
ALTER TABLE order_qc_logs ADD COLUMN IF NOT EXISTS shop_tier          text CHECK (shop_tier IN ('pro', 'amateur'));
ALTER TABLE order_qc_logs ADD COLUMN IF NOT EXISTS dataset_weight     real NOT NULL DEFAULT 1.0;
ALTER TABLE order_qc_logs ADD COLUMN IF NOT EXISTS diagnostics        jsonb;
ALTER TABLE order_qc_logs ADD COLUMN IF NOT EXISTS appeal_status      text NOT NULL DEFAULT 'NONE'
  CHECK (appeal_status IN ('NONE', 'PENDING', 'APPROVED', 'REJECTED'));
ALTER TABLE order_qc_logs ADD COLUMN IF NOT EXISTS appeal_reason      text;
ALTER TABLE order_qc_logs ADD COLUMN IF NOT EXISTS appeal_deadline_at timestamptz;
ALTER TABLE order_qc_logs ADD COLUMN IF NOT EXISTS appeal_created_at  timestamptz;
ALTER TABLE order_qc_logs ADD COLUMN IF NOT EXISTS appeal_decided_by  integer REFERENCES users(id);
ALTER TABLE order_qc_logs ADD COLUMN IF NOT EXISTS appeal_decided_at  timestamptz;
ALTER TABLE order_qc_logs ADD COLUMN IF NOT EXISTS appeal_note        text;
-- [RULE] คำร้องค้างได้ทีละ 1 ต่อคำสั่งซื้อ (ฐานข้อมูลบังคับเอง)
CREATE UNIQUE INDEX IF NOT EXISTS order_qc_logs_one_pending_idx ON order_qc_logs (order_id) WHERE appeal_status = 'PENDING';
CREATE INDEX IF NOT EXISTS order_qc_logs_appeal_idx ON order_qc_logs (appeal_deadline_at) WHERE appeal_status = 'PENDING';
CREATE TABLE IF NOT EXISTS order_qc_photos (
  qc_log_id  integer NOT NULL REFERENCES order_qc_logs(id) ON DELETE CASCADE,
  image_id   integer NOT NULL REFERENCES images(id) ON DELETE CASCADE,
  angle      text NOT NULL CHECK (angle IN ('front', 'angle45', 'base')),
  PRIMARY KEY (qc_log_id, angle)
);

-- ============================================================================
-- ราคากลางขั้นต่ำของทั้งระบบ (Admin Global Cost Baseline) — server/pricingBaseline.js
--   printer_models     ค่ากลางต่อรุ่นเครื่องพิมพ์ (กำลังไฟ ราคาเครื่อง อายุคืนทุน ค่าสึกหรอ ความเสี่ยงพิมพ์เสีย)
--   pricing_baseline   ค่าแรง เวลาเตรียมงาน ค่าแพ็กเกจจิ้ง ค่าไฟเริ่มต้น และราคาเส้นขั้นต่ำต่อกิโลกรัม (แถวเดียว id = 1)
--   shops.pricing_model_id / shops.pricing  รุ่นเครื่องที่ร้านใช้คิดราคา + ค่าที่ร้านตั้งเอง (ต่ำกว่าเกณฑ์ไม่ได้)
--   แก้ได้เฉพาะ Super Admin ที่หน้า /admin/pricing-baseline (ทุกครั้งบันทึกลง admin_audit_logs)
-- ============================================================================
CREATE TABLE IF NOT EXISTS printer_models (
  id                    serial PRIMARY KEY,
  name                  text NOT NULL UNIQUE,
  power_watts           numeric(7,1) NOT NULL CHECK (power_watts > 0),            -- กำลังไฟเฉลี่ยขณะพิมพ์ (W)
  baseline_price_thb    numeric(10,2) NOT NULL CHECK (baseline_price_thb > 0),    -- ราคาเครื่องอ้างอิง
  lifespan_hours        integer NOT NULL CHECK (lifespan_hours > 0),              -- อายุคืนทุน (ชั่วโมงพิมพ์)
  maintenance_per_hr    numeric(8,2) NOT NULL CHECK (maintenance_per_hr >= 0),    -- หัวฉีด แผ่นรองพิมพ์ สายพาน (บาท/ชม.)
  failure_rate_pct      numeric(5,2) NOT NULL CHECK (failure_rate_pct >= 0 AND failure_rate_pct < 50),   -- อัตราเสี่ยงพิมพ์เสียขั้นต่ำ
  active                boolean NOT NULL DEFAULT true,
  updated_at            timestamptz NOT NULL DEFAULT now()
);
-- รุ่นตั้งต้น: ใส่ครั้งแรกครั้งเดียว (ตารางว่าง) หลังจากนั้น Admin แก้/เพิ่มเองที่หน้า /admin/pricing-baseline
INSERT INTO printer_models (name, power_watts, baseline_price_thb, lifespan_hours, maintenance_per_hr, failure_rate_pct)
SELECT * FROM (VALUES
  ('Bambu Lab X1C',          150, 45000, 3300, 1.50, 6),
  ('Bambu Lab X2D',          180, 62000, 4000, 1.80, 5),
  ('Bambu Lab A1',            95, 13000, 3000, 1.00, 8),
  ('Elegoo Centauri Carbon', 140, 11500, 3000, 1.20, 8),
  ('Anycubic Kobra S1',      150, 15000, 3000, 1.20, 8),
  ('Creality K1C',           150, 14000, 3000, 1.50, 8)) v(name, w, price, life, maint, fail)
WHERE NOT EXISTS (SELECT 1 FROM printer_models);

CREATE TABLE IF NOT EXISTS pricing_baseline (
  id                        smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  electricity_default_thb   numeric(6,2) NOT NULL DEFAULT 4.50 CHECK (electricity_default_thb >= 3.00),   -- ค่าไฟมาตรฐานเริ่มต้น (บาท/หน่วย)
  labor_rate_per_hr         numeric(8,2) NOT NULL DEFAULT 120 CHECK (labor_rate_per_hr >= 0),           -- ค่าแรงขั้นต่ำ
  base_prep_mins            integer NOT NULL DEFAULT 15 CHECK (base_prep_mins BETWEEN 0 AND 240),       -- เตรียมไฟล์ + เก็บงาน ต่อชิ้น
  support_extra_mins        integer NOT NULL DEFAULT 10 CHECK (support_extra_mins BETWEEN 0 AND 240),   -- บวกเพิ่มเมื่อ Support > 10%
  misc_overhead_per_order   numeric(8,2) NOT NULL DEFAULT 15 CHECK (misc_overhead_per_order >= 0),      -- กล่อง กันกระแทก กาว ต่อออเดอร์
  min_margin_pct            numeric(5,2) NOT NULL DEFAULT 15 CHECK (min_margin_pct BETWEEN 0 AND 100),  -- กำไรขั้นต่ำของระบบ (ราคาพื้น)
  material_floor_per_kg     jsonb NOT NULL DEFAULT '{"PLA":450,"PETG":550,"ABS":550,"ASA":750,"TPU":900,"Resin":1200}'::jsonb,
  updated_by                integer REFERENCES users(id) ON DELETE SET NULL,
  updated_at                timestamptz NOT NULL DEFAULT now()
);
INSERT INTO pricing_baseline (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE shops ADD COLUMN IF NOT EXISTS pricing_model_id integer REFERENCES printer_models(id) ON DELETE SET NULL;
-- ค่าที่ร้านตั้งเอง { electricity_rate_thb, labor_rate_per_hr, depr_per_hr, maintenance_per_hr, failure_rate_pct, misc_per_order_thb, margin_pct, margin_level }
ALTER TABLE shops ADD COLUMN IF NOT EXISTS pricing jsonb NOT NULL DEFAULT '{}'::jsonb;
-- ร้านเดิม: เลือกรุ่นที่ตรงกับเครื่องหลักของร้าน (ไม่ตรง = Bambu Lab A1)
UPDATE shops s SET pricing_model_id = COALESCE(
    (SELECT m.id FROM printer_models m WHERE lower(m.name) = lower(s.printer->>'model')),
    (SELECT m.id FROM printer_models m WHERE m.name = 'Bambu Lab A1'))
 WHERE s.pricing_model_id IS NULL;

-- ── ตกแต่งหน้าร้าน (/shop/:code) — เจ้าของร้านตั้งเองผ่าน /api/seller/storefront (server/storefront.js) ──
--   theme_color          สีเน้นของหน้าร้าน (เลือกได้ 5 สีที่ระบบกำหนด)
--   banner_url           ภาพปก: preset:blueprint | preset:carbon | preset:light | preset:grid หรือ /api/images/:id ที่ร้านอัปโหลด (NULL = blueprint)
--   banner_position      ตำแหน่งแนวตั้งของภาพปกที่อัปโหลด 0–100 (%)
--   avatar_url           โลโก้ร้านที่อัปโหลด /api/images/:id (NULL = โลโก้เริ่มต้นของระบบ)
--   visibility_settings  เปิด/ปิดส่วนที่ลูกค้าเห็น { show_location, show_queue, show_stats, show_materials }
ALTER TABLE shops ADD COLUMN IF NOT EXISTS theme_color         text NOT NULL DEFAULT '#1D4ED8';
ALTER TABLE shops ADD COLUMN IF NOT EXISTS banner_url          text;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS banner_position     smallint NOT NULL DEFAULT 50 CHECK (banner_position BETWEEN 0 AND 100);
ALTER TABLE shops ADD COLUMN IF NOT EXISTS avatar_url          text;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS visibility_settings jsonb NOT NULL DEFAULT '{"show_location": true, "show_queue": true, "show_stats": true, "show_materials": true}'::jsonb;

-- ── ขนาดฐานพิมพ์มาตรฐานของแต่ละรุ่น (mm) — ปุ่ม "คืนสเปกตามรุ่น" ในหน้าเครื่องพิมพ์ของร้านใช้ค่านี้ / Admin แก้ได้ที่ /admin/pricing-baseline ──
ALTER TABLE printer_models ADD COLUMN IF NOT EXISTS build_x integer NOT NULL DEFAULT 256 CHECK (build_x BETWEEN 50 AND 2000);
ALTER TABLE printer_models ADD COLUMN IF NOT EXISTS build_y integer NOT NULL DEFAULT 256 CHECK (build_y BETWEEN 50 AND 2000);
ALTER TABLE printer_models ADD COLUMN IF NOT EXISTS build_z integer NOT NULL DEFAULT 256 CHECK (build_z BETWEEN 50 AND 2000);
-- รุ่นตั้งต้นที่ฐานพิมพ์ไม่ใช่ 256×256×256 (แก้ครั้งเดียว ถ้า Admin ยังไม่ได้แก้เอง)
UPDATE printer_models SET build_x = 250, build_y = 250, build_z = 250 WHERE name = 'Anycubic Kobra S1' AND build_x = 256 AND build_y = 256 AND build_z = 256;
UPDATE printer_models SET build_x = 220, build_y = 220, build_z = 250 WHERE name = 'Creality K1C' AND build_x = 256 AND build_y = 256 AND build_z = 256;

-- ============================================================================
-- ฐานข้อมูลกลางสเปกเครื่องพิมพ์ 3D (Master Printer Catalog) — แหล่งข้อมูลเดียวของทั้งเว็บ
--   ตารางจริง = printer_models (เดิมใช้คิดราคาอยู่แล้ว) เพิ่มคอลัมน์สเปกวิศวกรรม
--   VIEW printer_catalog = ชื่อคอลัมน์ตามสเปก (build_x_mm, depreciation_per_hr_thb ...) ไว้ query/รายงาน
--   เครื่องของร้าน (shops.printers JSON) อ้างรุ่นด้วย catalog_id → printer_models.id
--   Admin แก้/เพิ่มรุ่นที่ /admin/printers แล้วมีผลกับทุกร้าน + หน้าประเมินราคาทันที
-- ============================================================================
DROP VIEW IF EXISTS printer_catalog;
ALTER TABLE printer_models ALTER COLUMN build_x TYPE numeric(7,2);
ALTER TABLE printer_models ALTER COLUMN build_y TYPE numeric(7,2);
ALTER TABLE printer_models ALTER COLUMN build_z TYPE numeric(7,2);
ALTER TABLE printer_models ADD COLUMN IF NOT EXISTS seed_key            text UNIQUE;          -- รหัสรุ่นตั้งต้น (กันใส่ซ้ำเมื่อ Admin เปลี่ยนชื่อ)
ALTER TABLE printer_models ADD COLUMN IF NOT EXISTS brand               text NOT NULL DEFAULT 'อื่น ๆ';
ALTER TABLE printer_models ADD COLUMN IF NOT EXISTS technology          text NOT NULL DEFAULT 'FDM' CHECK (technology IN ('FDM', 'SLA'));
-- [RULE] แคตตาล็อกรับเครื่อง SLS (ผงไนลอน) ได้ด้วย — แต่ร้านยังเลือกรุ่น SLS มาคิดราคาไม่ได้ (server/seller-lib.js pickCatalog)
ALTER TABLE printer_models DROP CONSTRAINT IF EXISTS printer_models_technology_check;
ALTER TABLE printer_models ADD CONSTRAINT printer_models_technology_check CHECK (technology IN ('FDM', 'SLA', 'SLS'));
ALTER TABLE printer_models ADD COLUMN IF NOT EXISTS hotend_type         text NOT NULL DEFAULT '';
ALTER TABLE printer_models ADD COLUMN IF NOT EXISTS default_nozzle_mm   numeric(3,2);
ALTER TABLE printer_models ADD COLUMN IF NOT EXISTS max_nozzle_temp_c   integer CHECK (max_nozzle_temp_c BETWEEN 150 AND 500);
ALTER TABLE printer_models ADD COLUMN IF NOT EXISTS max_bed_temp_c      integer CHECK (max_bed_temp_c BETWEEN 0 AND 200);
ALTER TABLE printer_models ADD COLUMN IF NOT EXISTS chamber_temp_c      integer CHECK (chamber_temp_c BETWEEN 0 AND 150);   -- NULL = ไม่มีฮีตเตอร์ในตู้
ALTER TABLE printer_models ADD COLUMN IF NOT EXISTS is_enclosed         boolean NOT NULL DEFAULT false;
ALTER TABLE printer_models ADD COLUMN IF NOT EXISTS supported_materials jsonb NOT NULL DEFAULT '["PLA","PETG","TPU"]'::jsonb;

-- รุ่นตั้งต้น 100+ รุ่น: ใส่ครั้งเดียวต่อรุ่น (seed_key = id ของรุ่นตามสเปก เช่น bambu-x1c) — Admin แก้/ปิดแล้วจะไม่ถูกเขียนทับ
CREATE TEMP TABLE _catalog_seed AS SELECT * FROM (VALUES
  ('bambu-a1-mini', 'Bambu Lab', 'Bambu Lab A1 mini', 'FDM', 180, 180, 180, 'Quick-Swap Stainless', 0.4, 300, 80, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 9900, 2500, 95, 3.5, 12),
  ('bambu-a1', 'Bambu Lab', 'Bambu Lab A1', 'FDM', 256, 256, 256, 'Quick-Swap Stainless', 0.4, 300, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 16500, 2500, 120, 4.0, 11),
  ('bambu-p1p', 'Bambu Lab', 'Bambu Lab P1P', 'FDM', 256, 256, 256, 'All-Metal Stainless', 0.4, 300, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 21900, 3000, 130, 4.5, 10),
  ('bambu-p1s', 'Bambu Lab', 'Bambu Lab P1S', 'FDM', 256, 256, 256, 'All-Metal Stainless', 0.4, 300, 100, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA"]'::jsonb, 25900, 3000, 140, 4.5, 8),
  ('bambu-p2s', 'Bambu Lab', 'Bambu Lab P2S', 'FDM', 256, 256, 256, 'Quick-Swap Hardened Steel', 0.4, 300, 110, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 27900, 3000, 150, 4.5, 8),
  ('bambu-x1c', 'Bambu Lab', 'Bambu Lab X1 Carbon (X1C)', 'FDM', 256, 256, 256, 'All-Metal Hardened Steel', 0.4, 300, 110, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 42900, 3500, 150, 5.0, 7),
  ('bambu-x1e', 'Bambu Lab', 'Bambu Lab X1E', 'FDM', 256, 256, 256, 'High-Temp Hardened Steel', 0.4, 320, 120, 60, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 79000, 4000, 180, 6.0, 6),
  ('bambu-x2d', 'Bambu Lab', 'Bambu Lab X2D', 'FDM', 256, 256, 256, 'Dual-Nozzle Hardened Steel', 0.4, 320, 120, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 40900, 3000, 150, 5.0, 8),
  ('bambu-h2d', 'Bambu Lab', 'Bambu Lab H2D', 'FDM', 350, 320, 325, 'Dual-Extruder High-Flow', 0.4, 350, 120, 65, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 75000, 4000, 220, 6.5, 6),
  ('bambu-h2s', 'Bambu Lab', 'Bambu Lab H2S', 'FDM', 340, 320, 340, 'High-Flow Hardened Steel', 0.4, 350, 120, 65, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 59900, 4000, 200, 6.0, 6),
  ('anycubic-kobra-neo', 'Anycubic', 'Anycubic Kobra Neo', 'FDM', 220, 220, 250, 'Brass', 0.4, 260, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 5500, 1800, 100, 3.5, 16),
  ('anycubic-kobra2-neo', 'Anycubic', 'Anycubic Kobra 2 Neo', 'FDM', 220, 220, 250, 'Brass Volcano', 0.4, 260, 110, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 6500, 2000, 110, 3.5, 15),
  ('anycubic-kobra2-pro', 'Anycubic', 'Anycubic Kobra 2 Pro', 'FDM', 220, 220, 250, 'High-Speed All-Metal', 0.4, 260, 110, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 9500, 2200, 120, 4.0, 13),
  ('anycubic-kobra2-plus', 'Anycubic', 'Anycubic Kobra 2 Plus', 'FDM', 320, 320, 400, 'High-Speed All-Metal', 0.4, 260, 110, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 13900, 2200, 150, 4.5, 13),
  ('anycubic-kobra2-max', 'Anycubic', 'Anycubic Kobra 2 Max', 'FDM', 420, 420, 500, 'High-Flow Dual-Gear', 0.4, 260, 90, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 17900, 2500, 180, 5.0, 14),
  ('anycubic-kobra3', 'Anycubic', 'Anycubic Kobra 3', 'FDM', 250, 250, 260, 'Quick-Swap All-Metal', 0.4, 300, 110, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 11500, 2500, 130, 4.0, 12),
  ('anycubic-kobra3-max', 'Anycubic', 'Anycubic Kobra 3 Max', 'FDM', 420, 420, 500, 'High-Flow', 0.4, 300, 90, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 21900, 2500, 190, 5.0, 13),
  ('anycubic-kobra-s1', 'Anycubic', 'Anycubic Kobra S1', 'FDM', 250, 250, 250, 'Quick-Release Aerospace Ceramic', 0.4, 320, 120, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PA-CF"]'::jsonb, 15900, 2500, 140, 4.5, 10),
  ('anycubic-vyper', 'Anycubic', 'Anycubic Vyper', 'FDM', 245, 245, 260, 'Brass', 0.4, 260, 110, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 7500, 2000, 110, 3.5, 15),
  ('anycubic-m7-pro', 'Anycubic', 'Anycubic Photon Mono M7 Pro', 'SLA', 223, 126, 230, '14K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 16900, 2000, 100, 6.0, 12),
  ('anycubic-m7', 'Anycubic', 'Anycubic Photon Mono M7', 'SLA', 223.68, 126.72, 230, '14K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 11900, 2000, 90, 5.5, 12),
  ('anycubic-m7-max', 'Anycubic', 'Anycubic Photon Mono M7 Max', 'SLA', 298, 164, 300, '7K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 22900, 2000, 140, 6.5, 12),
  ('anycubic-m5s-pro', 'Anycubic', 'Anycubic Photon Mono M5s Pro', 'SLA', 223, 126, 200, '14K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 15900, 2000, 100, 6.0, 12),
  ('anycubic-m5s', 'Anycubic', 'Anycubic Photon Mono M5s', 'SLA', 218, 123, 200, '12K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 12500, 2000, 90, 5.5, 12),
  ('anycubic-m5', 'Anycubic', 'Anycubic Photon Mono M5', 'SLA', 218, 123, 200, '12K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 9900, 2000, 90, 5.5, 13),
  ('anycubic-mono4', 'Anycubic', 'Anycubic Photon Mono 4', 'SLA', 153.4, 87, 165, '10K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 6500, 1800, 60, 5.0, 13),
  ('anycubic-mono-x-6ks', 'Anycubic', 'Anycubic Photon Mono X 6Ks', 'SLA', 195, 122, 200, '6K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 9900, 2000, 80, 5.5, 13),
  ('anycubic-mono2', 'Anycubic', 'Anycubic Photon Mono 2', 'SLA', 165, 89, 143, '4K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 5500, 1800, 50, 5.0, 14),
  ('elegoo-neptune4', 'Elegoo', 'Elegoo Neptune 4', 'FDM', 225, 225, 265, 'High-Temp All-Metal', 0.4, 300, 110, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 8500, 2200, 120, 3.5, 13),
  ('elegoo-neptune4-pro', 'Elegoo', 'Elegoo Neptune 4 Pro', 'FDM', 225, 225, 265, 'All-Metal Segmented Bed', 0.4, 300, 110, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 9900, 2200, 125, 4.0, 12),
  ('elegoo-neptune4-plus', 'Elegoo', 'Elegoo Neptune 4 Plus', 'FDM', 320, 320, 385, 'High-Flow All-Metal', 0.4, 300, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 13500, 2500, 150, 4.5, 13),
  ('elegoo-neptune4-max', 'Elegoo', 'Elegoo Neptune 4 Max', 'FDM', 420, 420, 480, 'High-Flow All-Metal', 0.4, 300, 85, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 16900, 2500, 180, 5.0, 14),
  ('elegoo-neptune3-pro', 'Elegoo', 'Elegoo Neptune 3 Pro', 'FDM', 225, 225, 280, 'Brass All-Metal', 0.4, 260, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 6900, 2000, 110, 3.5, 15),
  ('elegoo-neptune3-plus', 'Elegoo', 'Elegoo Neptune 3 Plus', 'FDM', 320, 320, 400, 'Brass All-Metal', 0.4, 260, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 10900, 2200, 150, 4.0, 15),
  ('elegoo-neptune3-max', 'Elegoo', 'Elegoo Neptune 3 Max', 'FDM', 420, 420, 500, 'Brass All-Metal', 0.4, 260, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 13900, 2200, 180, 4.5, 15),
  ('elegoo-orangestorm-giga', 'Elegoo', 'Elegoo OrangeStorm Giga', 'FDM', 800, 800, 1000, 'Quad-Nozzle High-Flow', 0.6, 300, 110, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 69000, 3000, 600, 8.0, 15),
  ('elegoo-centauri-carbon', 'Elegoo', 'Elegoo Centauri Carbon', 'FDM', 256, 256, 256, 'Brass-Copper-Hardened Steel', 0.4, 320, 110, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PA-CF"]'::jsonb, 13900, 2500, 140, 4.5, 9),
  ('elegoo-centauri', 'Elegoo', 'Elegoo Centauri', 'FDM', 256, 256, 256, 'All-Metal', 0.4, 300, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 9500, 2500, 130, 4.0, 11),
  ('elegoo-saturn4-ultra-16k', 'Elegoo', 'Elegoo Saturn 4 Ultra 16K', 'SLA', 218.88, 122.88, 220, '16K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 17900, 2000, 110, 6.0, 11),
  ('elegoo-saturn4-ultra', 'Elegoo', 'Elegoo Saturn 4 Ultra', 'SLA', 218.88, 122.88, 220, '12K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 13900, 2000, 100, 6.0, 11),
  ('elegoo-saturn4', 'Elegoo', 'Elegoo Saturn 4', 'SLA', 218.88, 122.88, 220, '12K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 10900, 2000, 90, 5.5, 12),
  ('elegoo-saturn3-ultra', 'Elegoo', 'Elegoo Saturn 3 Ultra', 'SLA', 218.88, 122.88, 260, '12K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 11900, 2000, 90, 5.5, 12),
  ('elegoo-saturn3', 'Elegoo', 'Elegoo Saturn 3', 'SLA', 218.88, 122.88, 250, '12K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 8900, 2000, 90, 5.5, 13),
  ('elegoo-mars5-ultra', 'Elegoo', 'Elegoo Mars 5 Ultra', 'SLA', 153.36, 77.76, 165, '9K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 7900, 1800, 60, 5.0, 12),
  ('elegoo-mars5', 'Elegoo', 'Elegoo Mars 5', 'SLA', 143, 89, 150, '4K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 5500, 1800, 50, 5.0, 13),
  ('elegoo-mars4-ultra', 'Elegoo', 'Elegoo Mars 4 Ultra', 'SLA', 153.36, 77.76, 165, '9K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 6900, 1800, 55, 5.0, 13),
  ('elegoo-jupiter-se', 'Elegoo', 'Elegoo Jupiter SE', 'SLA', 277, 156, 300, '12K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 24900, 2200, 150, 6.5, 12),
  ('creality-k1c', 'Creality', 'Creality K1C', 'FDM', 220, 220, 250, 'Tri-Metal Unicorn', 0.4, 300, 100, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PA-CF"]'::jsonb, 16900, 2500, 140, 4.5, 10),
  ('creality-k1', 'Creality', 'Creality K1', 'FDM', 220, 220, 250, 'Ceramic Heater All-Metal', 0.4, 300, 100, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA"]'::jsonb, 13900, 2500, 140, 4.5, 10),
  ('creality-k1-max', 'Creality', 'Creality K1 Max', 'FDM', 300, 300, 300, 'Hardened Steel', 0.4, 300, 120, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 24900, 3000, 170, 5.0, 9),
  ('creality-k1-se', 'Creality', 'Creality K1 SE', 'FDM', 220, 220, 250, 'Ceramic Heater', 0.4, 300, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 9900, 2200, 120, 4.0, 12),
  ('creality-k2-plus', 'Creality', 'Creality K2 Plus', 'FDM', 350, 350, 350, 'Tri-Metal High-Flow', 0.4, 350, 120, 60, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 45900, 3500, 200, 5.5, 8),
  ('creality-k2-pro', 'Creality', 'Creality K2 Pro', 'FDM', 300, 300, 300, 'Tri-Metal High-Flow', 0.4, 350, 120, 60, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 34900, 3500, 180, 5.5, 8),
  ('creality-hi', 'Creality', 'Creality Hi', 'FDM', 260, 260, 300, 'Tri-Metal Unicorn', 0.4, 300, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 14900, 2500, 140, 4.5, 11),
  ('creality-ender3-v3-ke', 'Creality', 'Creality Ender-3 V3 KE', 'FDM', 220, 220, 240, 'Ceramic Heater', 0.4, 300, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 8900, 2200, 120, 3.5, 13),
  ('creality-ender3-v3-se', 'Creality', 'Creality Ender-3 V3 SE', 'FDM', 220, 220, 250, 'Brass', 0.4, 260, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 6500, 2000, 110, 3.5, 15),
  ('creality-ender3-v3', 'Creality', 'Creality Ender-3 V3', 'FDM', 220, 220, 250, 'Ceramic Heater Unicorn', 0.4, 300, 110, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 11900, 2500, 130, 4.0, 12),
  ('creality-ender3-v3-plus', 'Creality', 'Creality Ender-3 V3 Plus', 'FDM', 300, 300, 330, 'Ceramic Heater Unicorn', 0.4, 300, 110, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 15900, 2500, 160, 4.5, 12),
  ('creality-ender3-s1-pro', 'Creality', 'Creality Ender-3 S1 Pro', 'FDM', 220, 220, 270, 'Sprite Full-Metal', 0.4, 300, 110, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 9900, 2200, 120, 4.0, 14),
  ('creality-ender3-v2', 'Creality', 'Creality Ender-3 V2', 'FDM', 220, 220, 250, 'Brass Bowden', 0.4, 255, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 5900, 2000, 110, 3.5, 16),
  ('creality-ender5-s1', 'Creality', 'Creality Ender-5 S1', 'FDM', 220, 220, 280, 'Sprite Full-Metal', 0.4, 300, 110, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 13900, 2500, 130, 4.0, 12),
  ('creality-cr10-se', 'Creality', 'Creality CR-10 SE', 'FDM', 220, 220, 265, 'Sprite Full-Metal', 0.4, 300, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 11900, 2200, 130, 4.0, 13),
  ('creality-cr-m4', 'Creality', 'Creality CR-M4', 'FDM', 450, 450, 470, 'High-Flow Full-Metal', 0.4, 300, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 26900, 3000, 250, 5.5, 13),
  ('creality-halot-mage-s', 'Creality', 'Creality Halot-Mage S 14K', 'SLA', 218.88, 122.88, 230, '14K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 13900, 2000, 100, 6.0, 12),
  ('creality-halot-mage-pro', 'Creality', 'Creality Halot-Mage Pro', 'SLA', 228, 128, 230, '8K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 12900, 2000, 100, 6.0, 12),
  ('creality-halot-one-plus', 'Creality', 'Creality Halot-One Plus', 'SLA', 172, 102, 160, '4K MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 7900, 1800, 60, 5.0, 13),
  ('flashforge-ad5m-pro', 'Flashforge', 'Flashforge Adventurer 5M Pro', 'FDM', 220, 220, 220, 'Quick-Release', 0.4, 280, 110, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA"]'::jsonb, 15900, 2500, 135, 4.5, 10),
  ('flashforge-ad5m', 'Flashforge', 'Flashforge Adventurer 5M', 'FDM', 220, 220, 220, 'Quick-Release', 0.4, 280, 110, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 10900, 2500, 120, 4.0, 11),
  ('flashforge-ad5x', 'Flashforge', 'Flashforge AD5X', 'FDM', 220, 220, 220, 'Quick-Release Multi-Color', 0.4, 300, 110, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 13900, 2500, 130, 4.5, 11),
  ('flashforge-adventurer4', 'Flashforge', 'Flashforge Adventurer 4', 'FDM', 220, 200, 250, 'Quick-Swap', 0.4, 265, 100, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA"]'::jsonb, 15900, 2500, 130, 4.5, 11),
  ('flashforge-adventurer3', 'Flashforge', 'Flashforge Adventurer 3', 'FDM', 150, 150, 150, 'Quick-Swap', 0.4, 240, 100, NULL, true, '["PLA", "PETG", "TPU"]'::jsonb, 8900, 2000, 90, 3.5, 13),
  ('flashforge-guider3-ultra', 'Flashforge', 'Flashforge Guider 3 Ultra', 'FDM', 330, 330, 600, 'High-Temp Hardened Steel', 0.4, 350, 120, 60, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 99000, 4000, 400, 7.0, 8),
  ('flashforge-guider2s', 'Flashforge', 'Flashforge Guider IIs', 'FDM', 280, 250, 300, 'High-Temp', 0.4, 300, 120, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA"]'::jsonb, 49000, 3500, 250, 6.0, 9),
  ('flashforge-creator4', 'Flashforge', 'Flashforge Creator 4', 'FDM', 400, 350, 500, 'IDEX High-Temp', 0.4, 360, 120, 65, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 199000, 5000, 600, 8.0, 7),
  ('flashforge-creator-pro2', 'Flashforge', 'Flashforge Creator Pro 2', 'FDM', 200, 148, 150, 'IDEX', 0.4, 240, 100, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA"]'::jsonb, 19900, 2500, 150, 4.5, 11),
  ('prusa-core-one', 'Prusa', 'Prusa Core One', 'FDM', 250, 220, 270, 'Nextruder All-Metal', 0.4, 290, 120, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 49900, 4000, 120, 5.0, 7),
  ('prusa-mk4s', 'Prusa', 'Prusa MK4S', 'FDM', 250, 210, 220, 'Nextruder All-Metal', 0.4, 290, 120, NULL, false, '["PLA", "PETG", "TPU", "PLA-CF", "PETG-CF"]'::jsonb, 39900, 4000, 110, 4.5, 8),
  ('prusa-mk4', 'Prusa', 'Prusa MK4', 'FDM', 250, 210, 220, 'Nextruder All-Metal', 0.4, 290, 120, NULL, false, '["PLA", "PETG", "TPU", "PLA-CF", "PETG-CF"]'::jsonb, 36900, 4000, 110, 4.5, 8),
  ('prusa-mk3s-plus', 'Prusa', 'Prusa MK3S+', 'FDM', 250, 210, 210, 'E3D V6 Brass', 0.4, 300, 120, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 29900, 4000, 120, 4.5, 10),
  ('prusa-mini-plus', 'Prusa', 'Prusa MINI+', 'FDM', 180, 180, 180, 'Brass', 0.4, 280, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 16900, 3000, 80, 3.5, 10),
  ('prusa-xl', 'Prusa', 'Prusa XL', 'FDM', 360, 360, 360, 'Nextruder All-Metal', 0.4, 290, 120, NULL, false, '["PLA", "PETG", "TPU", "PLA-CF", "PETG-CF"]'::jsonb, 79900, 5000, 250, 6.0, 8),
  ('prusa-xl-5t', 'Prusa', 'Prusa XL 5-Toolhead', 'FDM', 360, 360, 360, '5-Toolhead Nextruder', 0.4, 290, 120, NULL, false, '["PLA", "PETG", "TPU", "PLA-CF", "PETG-CF"]'::jsonb, 159000, 5000, 300, 7.0, 8),
  ('prusa-sl1s', 'Prusa', 'Prusa SL1S Speed', 'SLA', 127, 80, 150, 'MSLA UV Resin', NULL, NULL, NULL, NULL, true, '["Resin"]'::jsonb, 64900, 4000, 80, 6.0, 9),
  ('voron-v02', 'Voron', 'Voron V0.2', 'FDM', 120, 120, 120, 'Mini Stealthburner All-Metal', 0.4, 300, 110, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA"]'::jsonb, 14900, 3000, 100, 4.0, 10),
  ('voron-trident-250', 'Voron', 'Voron Trident 250', 'FDM', 250, 250, 250, 'Stealthburner All-Metal', 0.4, 300, 110, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 32900, 4000, 200, 5.0, 8),
  ('voron-trident-300', 'Voron', 'Voron Trident 300', 'FDM', 300, 300, 250, 'Stealthburner All-Metal', 0.4, 300, 110, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 34900, 4000, 220, 5.0, 8),
  ('voron-trident-350', 'Voron', 'Voron Trident 350', 'FDM', 350, 350, 250, 'Stealthburner All-Metal', 0.4, 300, 110, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 36900, 4000, 250, 5.5, 8),
  ('voron-24-250', 'Voron', 'Voron 2.4 250', 'FDM', 250, 250, 250, 'Stealthburner All-Metal', 0.4, 300, 110, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 38900, 4000, 220, 5.0, 7),
  ('voron-24-300', 'Voron', 'Voron 2.4 300', 'FDM', 300, 300, 300, 'Stealthburner All-Metal', 0.4, 300, 110, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 41900, 4000, 250, 5.5, 7),
  ('voron-24-350', 'Voron', 'Voron 2.4 350', 'FDM', 350, 350, 350, 'Stealthburner All-Metal', 0.4, 300, 110, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 44900, 4000, 280, 5.5, 7),
  ('voron-switchwire', 'Voron', 'Voron Switchwire', 'FDM', 250, 210, 240, 'Afterburner All-Metal', 0.4, 300, 110, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA"]'::jsonb, 27900, 3500, 180, 5.0, 9),
  ('qidi-q1-pro', 'Qidi', 'Qidi Q1 Pro', 'FDM', 245, 245, 240, 'High-Temp Hardened Steel', 0.4, 350, 120, 60, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 17900, 3000, 180, 4.5, 9),
  ('qidi-plus4', 'Qidi', 'Qidi Plus4', 'FDM', 305, 305, 280, 'High-Temp Hardened Steel', 0.4, 370, 120, 65, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 27900, 3500, 220, 5.5, 8),
  ('qidi-x-plus3', 'Qidi', 'Qidi X-Plus 3', 'FDM', 280, 280, 270, 'High-Temp Hardened Steel', 0.4, 350, 120, 65, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 25900, 3500, 200, 5.0, 8),
  ('qidi-x-max3', 'Qidi', 'Qidi X-Max 3', 'FDM', 325, 325, 315, 'High-Temp Hardened Steel', 0.4, 350, 120, 65, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 31900, 3500, 220, 5.5, 8),
  ('qidi-x-smart3', 'Qidi', 'Qidi X-Smart 3', 'FDM', 175, 180, 170, 'All-Metal', 0.4, 300, 100, NULL, true, '["PLA", "PETG", "TPU", "ABS", "ASA"]'::jsonb, 11900, 2500, 120, 4.0, 10),
  ('sovol-sv06', 'Sovol', 'Sovol SV06', 'FDM', 220, 220, 250, 'All-Metal Planetary', 0.4, 300, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 6900, 2000, 110, 3.5, 14),
  ('sovol-sv06-plus', 'Sovol', 'Sovol SV06 Plus', 'FDM', 300, 300, 340, 'All-Metal Planetary', 0.4, 300, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 9900, 2200, 140, 4.0, 14),
  ('sovol-sv07', 'Sovol', 'Sovol SV07', 'FDM', 220, 220, 250, 'All-Metal High-Speed', 0.4, 300, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 8900, 2200, 120, 4.0, 13),
  ('sovol-sv07-plus', 'Sovol', 'Sovol SV07 Plus', 'FDM', 300, 300, 350, 'All-Metal High-Speed', 0.4, 300, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 12900, 2500, 150, 4.5, 13),
  ('sovol-sv08', 'Sovol', 'Sovol SV08', 'FDM', 350, 350, 345, 'High-Flow All-Metal', 0.4, 300, 100, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 17900, 3000, 200, 4.5, 11),
  -- ── รุ่นใหม่ปี 2026 (เพิ่มต่อท้าย — รุ่นเดิมด้านบนไม่แตะ) ──
  ('bambu-h2c', 'Bambu Lab', 'Bambu Lab H2C (Vortek)', 'FDM', 330, 320, 325, 'Vortek Auto-Swap Hardened Steel', 0.4, 350, 120, 65, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 89000, 4000, 220, 7.0, 6),
  ('bambu-p3c', 'Bambu Lab', 'Bambu Lab P3C (7-Head)', 'FDM', 256, 256, 260, 'Swaptek 7-Tool Quick-Swap', 0.4, 300, 110, NULL, false, '["PLA", "PETG", "TPU"]'::jsonb, 49900, 3500, 180, 6.0, 9),
  ('bambu-h3c', 'Bambu Lab', 'Bambu Lab H3C (9-Head)', 'FDM', 330, 320, 325, 'Swaptek 9-Tool Hardened Steel', 0.4, 350, 120, 65, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 109000, 4500, 250, 7.5, 6),
  ('anycubic-kobra-s1-max', 'Anycubic', 'Anycubic Kobra S1 Max', 'FDM', 350, 350, 350, 'Quick-Release Hardened Steel', 0.4, 320, 120, 60, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF"]'::jsonb, 24900, 3000, 180, 5.0, 9),
  ('creality-k2', 'Creality', 'Creality K2', 'FDM', 260, 260, 260, 'Tri-Metal High-Flow', 0.4, 350, 120, 60, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 27900, 3000, 160, 5.0, 8),
  ('prusa-core-one-l', 'Prusa', 'Prusa Core One L', 'FDM', 300, 300, 300, 'Nextruder High-Flow All-Metal', 0.4, 300, 120, 55, true, '["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PA-CF", "PET-CF"]'::jsonb, 64900, 4500, 160, 5.5, 7),
  ('formlabs-form4', 'Formlabs', 'Formlabs Form 4', 'SLA', 200, 125, 210, 'Low Force Display MSLA Resin', NULL, NULL, NULL, 35, true, '["Resin"]'::jsonb, 169000, 4000, 150, 12.0, 6)
) v(seed_key, brand, name, technology, build_x, build_y, build_z, hotend_type, default_nozzle_mm, max_nozzle_temp_c, max_bed_temp_c, chamber_temp_c, is_enclosed, supported_materials, baseline_price_thb, lifespan_hours, power_watts, maintenance_per_hr, failure_rate_pct);
-- รุ่นเดิม 6 รุ่น (ก่อนมีฐานข้อมูลกลาง): ผูก seed_key ด้วยชื่อ แล้วเติมสเปก + ค่ากลางตามตาราง (ครั้งเดียว)
UPDATE printer_models SET name = 'Bambu Lab X1 Carbon (X1C)' WHERE name = 'Bambu Lab X1C' AND seed_key IS NULL
   AND NOT EXISTS (SELECT 1 FROM printer_models WHERE name = 'Bambu Lab X1 Carbon (X1C)');
UPDATE printer_models m SET seed_key = s.seed_key FROM _catalog_seed s
 WHERE m.seed_key IS NULL AND lower(m.name) = lower(s.name) AND NOT EXISTS (SELECT 1 FROM printer_models x WHERE x.seed_key = s.seed_key);
UPDATE printer_models m SET brand = s.brand, technology = s.technology, build_x = s.build_x, build_y = s.build_y, build_z = s.build_z,
       hotend_type = s.hotend_type, default_nozzle_mm = s.default_nozzle_mm, max_nozzle_temp_c = s.max_nozzle_temp_c, max_bed_temp_c = s.max_bed_temp_c,
       chamber_temp_c = s.chamber_temp_c, is_enclosed = s.is_enclosed, supported_materials = s.supported_materials,
       baseline_price_thb = s.baseline_price_thb, lifespan_hours = s.lifespan_hours, power_watts = s.power_watts,
       maintenance_per_hr = s.maintenance_per_hr, failure_rate_pct = s.failure_rate_pct, updated_at = now()
  FROM _catalog_seed s WHERE m.seed_key = s.seed_key AND m.hotend_type = '';
INSERT INTO printer_models (seed_key, brand, name, technology, build_x, build_y, build_z, hotend_type, default_nozzle_mm, max_nozzle_temp_c, max_bed_temp_c, chamber_temp_c, is_enclosed, supported_materials, baseline_price_thb, lifespan_hours, power_watts, maintenance_per_hr, failure_rate_pct)
SELECT seed_key, brand, name, technology, build_x, build_y, build_z, hotend_type, default_nozzle_mm, max_nozzle_temp_c, max_bed_temp_c, chamber_temp_c, is_enclosed, supported_materials, baseline_price_thb, lifespan_hours, power_watts, maintenance_per_hr, failure_rate_pct FROM _catalog_seed s
 WHERE NOT EXISTS (SELECT 1 FROM printer_models m WHERE m.seed_key = s.seed_key OR lower(m.name) = lower(s.name));
-- [PROCESS] Bambu H2C / P3C / H3C เคยใส่ไว้ด้วยค่าประมาณการรอบแรก (บล็อก "รุ่นใหม่ Bambu Lab (2026)" ด้านล่าง)
--   → เขียนทับด้วยสเปกชุดใหม่ใน _catalog_seed ครั้งเดียว: เฉพาะแถวที่ชื่อ+ราคายังเป็นค่ารอบแรก (Admin แก้เองแล้ว = ไม่แตะ)
--   id เดิมไม่เปลี่ยน → เครื่องของร้านที่ผูก catalog_id ไว้ยังอยู่ครบ
UPDATE printer_models m SET name = s.name, technology = s.technology, build_x = s.build_x, build_y = s.build_y, build_z = s.build_z,
       hotend_type = s.hotend_type, default_nozzle_mm = s.default_nozzle_mm, max_nozzle_temp_c = s.max_nozzle_temp_c, max_bed_temp_c = s.max_bed_temp_c,
       chamber_temp_c = s.chamber_temp_c, is_enclosed = s.is_enclosed, supported_materials = s.supported_materials,
       baseline_price_thb = s.baseline_price_thb, lifespan_hours = s.lifespan_hours, power_watts = s.power_watts,
       maintenance_per_hr = s.maintenance_per_hr, failure_rate_pct = s.failure_rate_pct, updated_at = now()
  FROM _catalog_seed s, (VALUES ('bambu-h2c', 'Bambu Lab H2C', 79900), ('bambu-p3c', 'Bambu Lab P3C', 45900), ('bambu-h3c', 'Bambu Lab H3C', 89900)) old(seed_key, name, price)
 WHERE m.seed_key = s.seed_key AND s.seed_key = old.seed_key AND m.name = old.name AND m.baseline_price_thb = old.price;
DROP TABLE _catalog_seed;

CREATE VIEW printer_catalog AS
SELECT id, brand, name AS model_name, technology, build_x AS build_x_mm, build_y AS build_y_mm, build_z AS build_z_mm,
       hotend_type, default_nozzle_mm, max_nozzle_temp_c, max_bed_temp_c, chamber_temp_c, is_enclosed, supported_materials,
       baseline_price_thb, lifespan_hours, round(baseline_price_thb / lifespan_hours, 2) AS depreciation_per_hr_thb,
       power_watts, maintenance_per_hr AS maintenance_per_hr_thb, failure_rate_pct AS base_failure_rate_pct, active AS is_active, updated_at
  FROM printer_models;

-- เครื่องของร้าน: ผูก catalog_id ตามชื่อรุ่นเดิม (ครั้งเดียว — เครื่องที่มี catalog_id แล้วไม่แตะ)
UPDATE shops s SET printers = (
  SELECT jsonb_agg(CASE WHEN e.p ? 'catalog_id' THEN e.p
         ELSE e.p || jsonb_build_object('catalog_id', (SELECT m.id FROM printer_models m
              WHERE lower(m.name) = lower(e.p->>'model') OR (lower(e.p->>'model') = 'bambu lab x1c' AND m.seed_key = 'bambu-x1c') LIMIT 1)) END ORDER BY e.ord)
    FROM jsonb_array_elements(s.printers) WITH ORDINALITY e(p, ord))
 WHERE jsonb_typeof(s.printers) = 'array' AND jsonb_array_length(s.printers) > 0
   AND EXISTS (SELECT 1 FROM jsonb_array_elements(s.printers) x WHERE NOT x ? 'catalog_id');

-- ── รุ่นใหม่ Bambu Lab (2026): ขนาด/อุณหภูมิตามรีวิว CNC Kitchen + Eolas Prints, ราคาไทย = ประมาณการจากราคา USD (Admin ตรวจ/แก้ที่ /admin/printers) ──
INSERT INTO printer_models (seed_key, brand, name, technology, build_x, build_y, build_z, hotend_type, default_nozzle_mm, max_nozzle_temp_c, max_bed_temp_c, chamber_temp_c,
                            is_enclosed, supported_materials, baseline_price_thb, lifespan_hours, power_watts, maintenance_per_hr, failure_rate_pct)
SELECT * FROM (VALUES
  ('bambu-p3c', 'Bambu Lab', 'Bambu Lab P3C', 'FDM', 256, 256, 260, 'SwapTek Toolchanger Hardened Steel', 0.4, 300, 110, NULL::int, true,
   '["PLA","PETG","TPU","ABS","ASA","PC","PA","PA-CF","PET-CF"]'::jsonb, 45900, 3500, 160, 5.5, 6),
  ('bambu-h3c', 'Bambu Lab', 'Bambu Lab H3C', 'FDM', 330, 320, 325, 'SwapTek 9-Tool Changer Hardened Steel', 0.4, 350, 120, 65, true,
   '["PLA","PETG","TPU","ABS","ASA","PC","PA","PA-CF","PET-CF"]'::jsonb, 89900, 4000, 240, 7.0, 5),
  ('bambu-h2c', 'Bambu Lab', 'Bambu Lab H2C', 'FDM', 330, 320, 320, 'Vortek Induction Hotend Changer', 0.4, 350, 120, 65, true,
   '["PLA","PETG","TPU","ABS","ASA","PC","PA","PA-CF","PET-CF"]'::jsonb, 79900, 4000, 230, 6.5, 6)
) v(seed_key, brand, name, technology, build_x, build_y, build_z, hotend_type, default_nozzle_mm, max_nozzle_temp_c, max_bed_temp_c, chamber_temp_c,
    is_enclosed, supported_materials, baseline_price_thb, lifespan_hours, power_watts, maintenance_per_hr, failure_rate_pct)
WHERE NOT EXISTS (SELECT 1 FROM printer_models m WHERE m.seed_key = v.seed_key OR lower(m.name) = lower(v.name));

-- ═════════════════════════════════════════════════════════════════════════════
-- ฐานข้อมูลวัสดุกลาง (materials_catalog): ครบ 3 เทคโนโลยี FDM / SLA / SLS
--   มีทุกวัสดุแม้ยังไม่มีร้านรับพิมพ์ (หน้า /quote ให้ลูกค้าดูสเปกและราคาประเมินได้ แต่ยังสั่งไม่ได้)
--   code = รหัสที่ใช้ทั้งระบบ (shop_materials.material_type, orders.material, printer_models.supported_materials)
--   needs_enclosure = ต้องเครื่องตู้ปิด / needs_hardened = ต้องหัวฉีดเหล็กแข็ง (วัสดุผสมเส้นใย)
--   floor_price_per_kg = ราคาเส้นขั้นต่ำตั้งต้น (Admin แก้ได้ที่ pricing_baseline.material_floor_per_kg)
-- ═════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS materials_catalog (
  code                 text PRIMARY KEY,
  technology           text NOT NULL CHECK (technology IN ('FDM', 'SLA', 'SLS')),
  name                 text NOT NULL,
  full_name            text NOT NULL DEFAULT '',
  description          text NOT NULL DEFAULT '',
  guide                text NOT NULL DEFAULT '',       -- คำแนะนำการใช้งาน (กางดูในหน้า /quote)
  tags                 jsonb NOT NULL DEFAULT '[]'::jsonb,
  density              numeric(5,3) NOT NULL,           -- g/cm³
  rate_strength        smallint NOT NULL CHECK (rate_strength BETWEEN 1 AND 5),
  rate_heat            smallint NOT NULL CHECK (rate_heat BETWEEN 1 AND 5),
  rate_uv              smallint NOT NULL CHECK (rate_uv BETWEEN 1 AND 5),
  rate_flex            smallint NOT NULL CHECK (rate_flex BETWEEN 1 AND 5),
  heat_c               integer,                         -- ทนความร้อนถึง (°C โดยประมาณ)
  min_wall_mm          numeric(4,2),
  finish               text NOT NULL DEFAULT '',
  needs_enclosure      boolean NOT NULL DEFAULT false,
  needs_hardened       boolean NOT NULL DEFAULT false,
  min_nozzle_temp_c    integer,                         -- เครื่องต้องร้อนได้อย่างน้อยเท่านี้
  nozzle_temp_c        integer,                         -- อุณหภูมิพิมพ์มาตรฐาน (ค่าเริ่มต้นตอนร้านเพิ่มม้วน)
  bed_temp_c           integer,
  typical_price_per_kg numeric(8,2) NOT NULL,           -- ราคาท้องตลาดโดยประมาณ (ค่าเริ่มต้นตอนร้านเพิ่มม้วน)
  floor_price_per_kg   numeric(8,2) NOT NULL,
  sort_order           integer NOT NULL DEFAULT 0,
  is_active            boolean NOT NULL DEFAULT true,
  updated_at           timestamptz NOT NULL DEFAULT now()
);
INSERT INTO materials_catalog (code, technology, name, full_name, description, guide, tags, density, rate_strength, rate_heat, rate_uv, rate_flex,
  heat_c, min_wall_mm, finish, needs_enclosure, needs_hardened, min_nozzle_temp_c, nozzle_temp_c, bed_temp_c, typical_price_per_kg, floor_price_per_kg, sort_order)
VALUES
  ('PLA', 'FDM', 'PLA', 'Polylactic Acid', 'พิมพ์ง่าย ผิวสวย สีเยอะ เหมาะกับงานตั้งโชว์และต้นแบบทั่วไป',
   'ใช้ในร่มเท่านั้น เริ่มอ่อนตัวราว 55°C อย่าทิ้งไว้ในรถกลางแดด', '["ตั้งโชว์","ผิวสวย","ประหยัด"]', 1.24, 3, 1, 1, 1, 55, 0.8, 'ผิวด้าน ผิวเงา ซิลค์', false, false, NULL, 210, 60, 450, 450, 10),
  ('PLA+', 'FDM', 'PLA+ / Tough PLA', 'Toughened Polylactic Acid', 'แข็งแรงและเหนียวกว่า PLA ปกติ ทนแรงกระแทกได้ดีขึ้น',
   'งานใช้งานในร่มที่ต้องรับแรงหรือตกพื้นได้ เช่น ขายึด ตัวล็อก ของเล่น', '["เหนียวกว่า PLA","ทนกระแทก","ใช้งานในร่ม"]', 1.24, 4, 1, 1, 2, 58, 0.8, 'ผิวด้าน', false, false, 210, 220, 60, 550, 500, 20),
  ('PETG', 'FDM', 'PETG', 'Polyethylene Terephthalate Glycol', 'เหนียว ไม่เปราะ ทนน้ำและความชื้น เหมาะกับชิ้นส่วนใช้งานและกล่องอุปกรณ์',
   'งานโดนน้ำ ความชื้น หรือรับแรงต่อเนื่อง ใช้กลางแจ้งได้ระยะหนึ่ง ผิวมันเงา', '["ทนน้ำ","เหนียว","รับแรง"]', 1.27, 4, 3, 3, 2, 75, 1.0, 'ผิวมันเงา ใสได้', false, false, 230, 240, 80, 550, 550, 30),
  ('ABS', 'FDM', 'ABS', 'Acrylonitrile Butadiene Styrene', 'ทนความร้อนสูง ขัดแต่งผิวและทำสีง่าย เหมาะกับงานวิศวกรรมและชิ้นส่วนยานยนต์',
   'ต้องพิมพ์ด้วยเครื่องตู้ปิด ขัดผิว อบไอ Acetone และทำสีได้ ไม่ทน UV นาน', '["ทนร้อน","ขัดผิวได้","ยานยนต์"]', 1.04, 4, 4, 2, 2, 95, 1.2, 'ผิวด้าน ขัดเรียบได้', true, false, 240, 250, 100, 550, 550, 40),
  ('ASA', 'FDM', 'ASA', 'Acrylonitrile Styrene Acrylate', 'ทนแดดและรังสี UV ไม่เหลืองกรอบ เหมาะกับงานกลางแจ้ง (Outdoor)',
   'ต้องพิมพ์ด้วยเครื่องตู้ปิด ใช้แทน ABS สำหรับงานที่ตากแดดนาน ๆ', '["ทนแดด UV","กลางแจ้ง","ทนร้อน"]', 1.07, 4, 4, 5, 2, 95, 1.2, 'ผิวด้าน', true, false, 240, 255, 100, 750, 750, 50),
  ('TPU', 'FDM', 'TPU (Flexible)', 'Thermoplastic Polyurethane 95A', 'ยืดหยุ่นสูง บิดงอได้คล้ายยาง ทนแรงกระแทกและการเสียดสี',
   'ซีล ปลอก ขาตั้งกันลื่น เคส พิมพ์ช้ากว่าวัสดุอื่น ความแข็ง Shore 95A', '["ยืดหยุ่น","กันกระแทก","กันลื่น"]', 1.21, 3, 2, 3, 5, 60, 1.2, 'ผิวกึ่งด้าน นุ่มมือ', false, false, 210, 225, 50, 900, 900, 60),
  ('PC', 'FDM', 'PC (Polycarbonate)', 'Polycarbonate', 'แข็งแกร่งระดับวิศวกรรม ทนความร้อนสูงกว่า 110°C และทนแรงกระแทกสูงมาก',
   'ต้องเครื่องตู้ปิดที่หัวพิมพ์ร้อนได้ 260°C ขึ้นไป งานโครงสร้าง ฝาครอบเครื่องจักร ชิ้นส่วนใกล้ความร้อน', '["ทนร้อน 110°C+","ทนกระแทกสูง","วิศวกรรม"]', 1.20, 5, 5, 3, 2, 115, 1.2, 'ผิวด้าน กึ่งใส', true, false, 260, 270, 110, 1100, 1000, 70),
  ('PP', 'FDM', 'PP (Polypropylene)', 'Polypropylene', 'น้ำหนักเบา ทนสารเคมีสูง ยืดหยุ่นตัวและทนการพับงอซ้ำ ๆ ได้ดีเยี่ยม',
   'บานพับในตัว (Living hinge) ภาชนะใส่สารเคมี ชิ้นส่วนที่ต้องเบา พิมพ์ยาก งานอาจบิดตัวเล็กน้อย', '["เบา","ทนสารเคมี","พับงอซ้ำได้"]', 0.90, 3, 3, 2, 4, 90, 1.2, 'ผิวด้าน ลื่นมือ', false, false, 220, 230, 90, 1200, 1000, 80),
  ('HIPS', 'FDM', 'PS / HIPS (Polystyrene)', 'High Impact Polystyrene', 'น้ำหนักเบา ขึ้นรูปแม่นยำ ทนแรงกระแทก เหมาะกับงานโมเดลสถาปัตย์และชิ้นส่วนเฉพาะทาง',
   'ต้องพิมพ์ด้วยเครื่องตู้ปิด ใช้ทำโมเดลสถาปัตย์และเป็นวัสดุค้ำที่ละลายใน Limonene ได้', '["เบา","แม่นยำ","โมเดลสถาปัตย์"]', 1.04, 3, 3, 2, 2, 90, 1.2, 'ผิวด้าน ทำสีง่าย', true, false, 230, 240, 100, 700, 600, 90),
  ('PA', 'FDM', 'PA / Nylon', 'Polyamide (Nylon)', 'ทนการเสียดสีสูง เหนียว เหมาะกับเฟืองและชิ้นส่วนกลไกเคลื่อนที่',
   'ต้องเครื่องตู้ปิดที่หัวพิมพ์ร้อนได้ 250°C ขึ้นไป ดูดความชื้นง่าย ร้านต้องอบเส้นก่อนพิมพ์', '["ทนเสียดสี","เหนียว","เฟือง/กลไก"]', 1.14, 4, 4, 3, 3, 120, 1.2, 'ผิวด้าน', true, false, 250, 260, 90, 1200, 1000, 100),
  ('PA-CF', 'FDM', 'PA-CF / PET-CF (Carbon Fiber)', 'Carbon Fiber Reinforced Nylon / PET', 'ผสมเส้นใยคาร์บอน แข็งแกร่งพิเศษ น้ำหนักเบา ไม่บิดตัว',
   'ต้องหัวฉีดเหล็กแข็ง (Hardened Steel) และเครื่องตู้ปิด แนะนำหัว 0.6 mm งานจิ๊ก ฟิกซ์เจอร์ โดรน ชิ้นส่วนรับแรงสูง', '["แข็งพิเศษ","เบา","ไม่บิดตัว"]', 1.20, 5, 5, 4, 1, 150, 1.2, 'ผิวด้านเนื้อคาร์บอน', true, true, 270, 280, 90, 1800, 1500, 110),
  ('Resin', 'SLA', 'Standard Resin', 'Standard Photopolymer Resin', 'ผิวเรียบเนียนกริบ เก็บรายละเอียดเล็ก ๆ ได้คมชัด (โมเดลฟิกเกอร์ / ต้นแบบละเอียด)',
   'ฟิกเกอร์ โมเดลย่อส่วน จิวเวลรี่ต้นแบบ ค่อนข้างเปราะ ไม่เหมาะกับงานรับแรง', '["ผิวเนียน","รายละเอียดสูง","ฟิกเกอร์"]', 1.12, 2, 2, 1, 1, 50, 0.6, 'ผิวเนียนมาก', false, false, NULL, NULL, NULL, 1200, 1200, 200),
  ('Resin-Tough', 'SLA', 'Tough / ABS-Like Resin', 'Tough ABS-Like Resin', 'เรซินเหนียวพิเศษ ทนแรงกระแทก เจาะรูหรือขันสกรูได้ไม่แตกง่าย',
   'ชิ้นส่วนที่ต้องประกอบ ขันสกรู หรือสแนปฟิต แต่ยังต้องการผิวเนียนแบบเรซิน', '["เหนียว","ขันสกรูได้","ผิวเนียน"]', 1.15, 4, 2, 1, 2, 55, 0.8, 'ผิวเนียน', false, false, NULL, NULL, NULL, 1800, 1500, 210),
  ('Resin-Clear', 'SLA', 'Clear / Transparent Resin', 'Clear Photopolymer Resin', 'เรซินใสโปร่งแสง เหมาะกับงานเลนส์ ฝาครอบไฟ หรือโชว์โครงสร้างภายใน',
   'ใสที่สุดเมื่อขัดและเคลือบผิว งานฝาครอบไฟ LED ท่อดูการไหล โมเดลโชว์ภายใน', '["ใส","โปร่งแสง","ฝาครอบไฟ"]', 1.10, 2, 2, 1, 1, 50, 0.8, 'ใส ขัดเงาได้', false, false, NULL, NULL, NULL, 1700, 1500, 220),
  ('Resin-HT', 'SLA', 'High-Temp Resin', 'High Temperature Resin', 'เรซินทนความร้อนสูง เหมาะกับงานแม่พิมพ์หรือชิ้นส่วนใกล้แหล่งความร้อน',
   'แม่พิมพ์ซิลิโคน/ฉีดแว็กซ์ ชิ้นส่วนใกล้มอเตอร์หรือหลอดไฟ ทนได้ราว 200°C แต่เปราะ', '["ทนร้อน 200°C","แม่พิมพ์","ผิวเนียน"]', 1.15, 3, 5, 2, 1, 200, 1.0, 'ผิวเนียน', false, false, NULL, NULL, NULL, 3500, 3000, 230),
  ('PA12-SLS', 'SLS', 'PA12 Nylon (SLS)', 'Polyamide 12 Powder', 'พิมพ์ผงไนลอนอุตสาหกรรม ไม่ต้องใช้ Support แข็งแรงรอบทิศทางและผิวสากสวยงามแบบชิ้นงานผลิตจริง',
   'ชิ้นส่วนใช้งานจริงจำนวนหลายชิ้น รูปทรงซับซ้อน ข้อต่อที่ขยับได้ในตัว ย้อมสีดำหรือพ่นสีได้', '["ไม่ต้อง Support","แข็งแรงรอบทิศ","งานผลิตจริง"]', 1.01, 4, 4, 3, 2, 150, 0.8, 'ผิวสากเนื้อทราย ย้อมสีได้', false, false, NULL, NULL, NULL, 3500, 3000, 300),
  ('PA11-SLS', 'SLS', 'PA11 Nylon (SLS)', 'Polyamide 11 Powder', 'ยืดหยุ่นและทนแรงกระแทกสูงกว่า PA12 เหมาะกับชิ้นส่วนที่ต้องรับแรงบิดงอ',
   'คลิปล็อก บานพับ อุปกรณ์กีฬา ชิ้นส่วนที่ต้องงอซ้ำ ผลิตจากน้ำมันละหุ่ง (Bio-based)', '["ยืดหยุ่นกว่า PA12","ทนกระแทก","รับแรงบิด"]', 1.03, 4, 4, 3, 4, 180, 0.8, 'ผิวสากเนื้อทราย ย้อมสีได้', false, false, NULL, NULL, NULL, 4000, 3500, 310)
ON CONFLICT (code) DO NOTHING;

-- ราคาเส้นขั้นต่ำของวัสดุใหม่ → ค่ากลางของ Admin (เติมเฉพาะวัสดุที่ยังไม่มี — ค่าที่ Admin ตั้งไว้แล้วไม่แตะ)
UPDATE pricing_baseline b SET material_floor_per_kg =
  (SELECT jsonb_object_agg(code, floor_price_per_kg) FROM materials_catalog) || b.material_floor_per_kg
 WHERE id = 1 AND EXISTS (SELECT 1 FROM materials_catalog m WHERE NOT b.material_floor_per_kg ? m.code);

-- ── หัวฉีดที่แต่ละเครื่องของร้านมีพร้อมเปลี่ยน (shop_machine_nozzles) ──────────────────────
--   shop_code = ร้าน (รหัสหลักของตาราง shops) / shop_machine_id = id เครื่องใน shops.printers เช่น P1
--   extra_risk_pct = % เผื่อพิมพ์เสียที่บวกเพิ่มเมื่อใช้หัวนี้ (หัว 0.2 mm ตันง่าย +5%)
CREATE TABLE IF NOT EXISTS shop_machine_nozzles (
  id                  serial PRIMARY KEY,
  shop_code           text NOT NULL REFERENCES shops(shop_code) ON DELETE CASCADE,
  shop_machine_id     text NOT NULL,
  nozzle_diameter_mm  numeric(3,2) NOT NULL CHECK (nozzle_diameter_mm IN (0.2, 0.4, 0.6, 0.8, 1.0)),
  nozzle_material     text NOT NULL DEFAULT 'Brass' CHECK (nozzle_material IN ('Brass', 'Hardened Steel', 'Stainless Steel')),
  is_default          boolean NOT NULL DEFAULT false,
  extra_risk_pct      numeric(4,1) NOT NULL DEFAULT 0 CHECK (extra_risk_pct BETWEEN 0 AND 30),
  UNIQUE (shop_code, shop_machine_id, nozzle_diameter_mm)
);
CREATE INDEX IF NOT EXISTS shop_machine_nozzles_shop_idx ON shop_machine_nozzles (shop_code);
-- เครื่อง FDM ที่ยังไม่มีข้อมูลหัวฉีด → หัว 0.4 mm ตามสเปกรุ่น (หัวเหล็กแข็งถ้ารุ่นนั้นมาพร้อมหัวเหล็กแข็ง)
INSERT INTO shop_machine_nozzles (shop_code, shop_machine_id, nozzle_diameter_mm, nozzle_material, is_default, extra_risk_pct)
SELECT s.shop_code, e.p->>'id', 0.4,
       CASE WHEN m.hotend_type ILIKE '%hardened%' THEN 'Hardened Steel' ELSE 'Brass' END, true, 0
  FROM shops s
 CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.printers) = 'array' THEN s.printers ELSE '[]'::jsonb END) e(p)
  LEFT JOIN printer_models m ON m.id = CASE WHEN jsonb_typeof(e.p->'catalog_id') = 'number' THEN (e.p->>'catalog_id')::int END
 WHERE coalesce(m.technology, 'FDM') = 'FDM' AND e.p ? 'id'
   AND NOT EXISTS (SELECT 1 FROM shop_machine_nozzles n WHERE n.shop_code = s.shop_code AND n.shop_machine_id = e.p->>'id')
ON CONFLICT DO NOTHING;

-- ── คำขอวัสดุ/เทคโนโลยีที่ยังไม่มีร้านรับ (ปุ่ม "แจ้งเตือนเมื่อเปิดให้บริการ") ──────────────
--   ร้านเพิ่มสต็อกวัสดุนั้นครั้งแรก → ระบบส่งอีเมลแจ้งผู้ขอ แล้วจด notified_at
CREATE TABLE IF NOT EXISTS material_requests (
  id             serial PRIMARY KEY,
  user_id        integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  material_code  text NOT NULL REFERENCES materials_catalog(code),
  note           text NOT NULL DEFAULT '',
  spec           jsonb NOT NULL DEFAULT '{}'::jsonb,   -- ขนาด/ปริมาตร/จำนวนที่ลูกค้าประเมินไว้ (ดูความต้องการตลาด)
  created_at     timestamptz NOT NULL DEFAULT now(),
  notified_at    timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS material_requests_open_idx ON material_requests (user_id, material_code) WHERE notified_at IS NULL;

-- ── สินค้าขายหน้าร้าน (เอาผลงานมาตั้งขาย) + ตัวปรับแต่งสินค้า 3D ─────────────────────────
--   portfolio_item_id   ผลงานที่ใช้รูป/ไฟล์ 3 มิติ (ไม่ต้องอัปโหลดใหม่) — null = ใช้ภาพ 3D จากตัวปรับแต่งแทน
--   gallery_item_ids    ผลงานอื่นของร้านที่ใช้เป็นรูปมุมอื่นในแกลเลอรี
--   stock_mode          MADE_TO_ORDER = พิมพ์เมื่อมีคนสั่ง (ตัดสต็อกเส้นตอนเริ่มพิมพ์) / IN_STOCK = มีของพร้อมส่ง stock_qty ชิ้น
--   variants            [{ name: 'ขนาด', options: [{ label: 'S 40 mm', add: 0 }, { label: 'L 60 mm', add: 50 }] }]
--   color_from_stock    true = ลูกค้าเลือกสีจากเส้นที่ร้านมีในสต็อกจริง (วัสดุ material)
--   customizer_config   null = สินค้าปกติ / { template: keychain|nameplate|sign, allow_text, allow_image, max_chars,
--                        default_text, width_mm, height_mm, thickness_mm, dual_color, fee_thb }
CREATE TABLE IF NOT EXISTS shop_products (
  id                 serial PRIMARY KEY,
  shop_code          text NOT NULL REFERENCES shops(shop_code) ON DELETE CASCADE,
  portfolio_item_id  integer REFERENCES showcase_items(showcase_id) ON DELETE SET NULL,
  gallery_item_ids   integer[] NOT NULL DEFAULT '{}',
  title              text NOT NULL,
  description        text NOT NULL DEFAULT '',
  base_price_thb     numeric(10,2) NOT NULL CHECK (base_price_thb > 0),
  stock_mode         text NOT NULL DEFAULT 'MADE_TO_ORDER' CHECK (stock_mode IN ('MADE_TO_ORDER', 'IN_STOCK')),
  stock_qty          integer NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  variants           jsonb NOT NULL DEFAULT '[]'::jsonb,
  customizer_config  jsonb,
  material           text NOT NULL DEFAULT 'PLA',
  color_from_stock   boolean NOT NULL DEFAULT false,
  grams_per_unit     integer NOT NULL DEFAULT 20 CHECK (grams_per_unit BETWEEN 1 AND 5000),
  size_text          text NOT NULL DEFAULT '',     -- ขนาดจริง เช่น "60 × 20 × 4 mm"
  care_text          text NOT NULL DEFAULT '',     -- วิธีดูแลรักษา
  lead_days          integer NOT NULL DEFAULT 3 CHECK (lead_days BETWEEN 0 AND 60),   -- เตรียมจัดส่งภายในกี่วัน
  is_active          boolean NOT NULL DEFAULT true,
  sort_order         integer NOT NULL DEFAULT 0,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shop_products_shop_idx ON shop_products (shop_code, is_active);

-- รายการสินค้าในคำสั่งซื้อ (คำสั่งซื้อจากตะกร้า: 1 ใบต่อร้าน หลายรายการ ค่าส่งรอบเดียว)
--   options  { ตัวเลือก: ค่า } ที่ลูกค้าเลือก / colors { base: {name,hex}, text: {name,hex} }
--   custom   ค่าตัวปรับแต่ง (ข้อความ ฟอนต์ ขนาด ความนูน สไตล์ รูปโลโก้ขาวดำ) — ร้านสร้างโมเดลซ้ำได้จากค่าเหล่านี้
CREATE TABLE IF NOT EXISTS order_items (
  id             serial PRIMARY KEY,
  order_id       integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id     integer REFERENCES shop_products(id) ON DELETE SET NULL,
  title          text NOT NULL,
  unit_price_thb numeric(10,2) NOT NULL,
  qty            integer NOT NULL CHECK (qty BETWEEN 1 AND 500),
  stock_mode     text NOT NULL DEFAULT 'MADE_TO_ORDER',
  options        jsonb NOT NULL DEFAULT '{}'::jsonb,
  colors         jsonb NOT NULL DEFAULT '{}'::jsonb,
  custom         jsonb,
  image_url      text,
  material       text NOT NULL DEFAULT '',
  grams          integer NOT NULL DEFAULT 0   -- เส้นที่ใช้ทั้งบรรทัด (ตัดสต็อกตอนเริ่มพิมพ์ เฉพาะ MADE_TO_ORDER)
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items (order_id);
CREATE INDEX IF NOT EXISTS order_items_product_idx ON order_items (product_id);


-- ── โค้ดส่วนลด (server/promos.js) ─────────────────────────────────────────────────────────────
-- shop_id = รหัสร้าน (shop_code) ของโค้ดที่ร้านสร้างเอง (ใช้ได้เฉพาะร้านนั้น ร้านรับส่วนลดเอง)
--           NULL = โค้ดแพลตฟอร์มที่ Super Admin สร้าง (แพลตฟอร์มออกส่วนลดให้ ร้านยังได้ยอดเต็ม)
-- plan_key = จำกัดว่าโค้ดแพ็กเกจใช้กับแพ็กเกจไหน (NULL = ทุกแพ็กเกจ) เช่น FOUNDING399 ใช้กับ Pro Studio เท่านั้น
CREATE TABLE IF NOT EXISTS promo_codes (
  id               serial PRIMARY KEY,
  code             text NOT NULL CHECK (code ~ '^[A-Z0-9_-]{3,24}$'),
  discount_type    text NOT NULL CHECK (discount_type IN ('PERCENT', 'FIXED_THB')),
  discount_value   numeric(10,2) NOT NULL CHECK (discount_value > 0),
  scope            text NOT NULL DEFAULT 'ALL' CHECK (scope IN ('ALL', 'PRINT_ORDER', 'SUBSCRIPTION')),
  shop_id          text REFERENCES shops(shop_code) ON DELETE CASCADE,
  plan_key         text CHECK (plan_key IN ('starter', 'pro_studio')),
  max_discount_thb numeric(10,2) CHECK (max_discount_thb IS NULL OR max_discount_thb > 0),
  min_spend_thb    numeric(10,2) NOT NULL DEFAULT 0 CHECK (min_spend_thb >= 0),
  usage_limit      integer CHECK (usage_limit IS NULL OR usage_limit > 0),
  per_user_limit   integer NOT NULL DEFAULT 1 CHECK (per_user_limit > 0),
  used_count       integer NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  expires_at       timestamptz,
  is_active        boolean NOT NULL DEFAULT true,
  note             text NOT NULL DEFAULT '',
  created_by       integer REFERENCES users(id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (discount_type <> 'PERCENT' OR discount_value <= 100),
  CHECK (shop_id IS NULL OR scope = 'PRINT_ORDER')
);
CREATE UNIQUE INDEX IF NOT EXISTS promo_codes_code_idx ON promo_codes (code);
CREATE INDEX IF NOT EXISTS promo_codes_shop_idx ON promo_codes (shop_id);

-- การใช้โค้ดแต่ละครั้ง (จองตอนสร้างคำสั่งซื้อ/รายการชำระ คืนสิทธิ์เมื่อยกเลิก)
CREATE TABLE IF NOT EXISTS promo_redemptions (
  id              serial PRIMARY KEY,
  promo_id        integer NOT NULL REFERENCES promo_codes(id) ON DELETE CASCADE,
  user_id         integer REFERENCES users(id) ON DELETE SET NULL,
  shop_code       text,                                   -- ร้านที่ซื้อแพ็กเกจ (โค้ดแพ็กเกจนับสิทธิ์ต่อร้าน)
  order_id        integer REFERENCES orders(id) ON DELETE CASCADE,
  shop_payment_id integer REFERENCES shop_payments(id) ON DELETE CASCADE,
  discount_thb    numeric(10,2) NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS promo_redemptions_promo_idx ON promo_redemptions (promo_id, user_id);

-- คำสั่งซื้อ: total_thb = ยอดที่ลูกค้าจ่ายจริง (หักส่วนลดแล้ว)
-- โค้ดแพลตฟอร์ม (funded_by = platform): ร้านได้ total_thb + promo_discount_thb (แพลตฟอร์มออกส่วนต่าง)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS promo_code text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS promo_discount_thb numeric(10,2) NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS promo_funded_by text CHECK (promo_funded_by IN ('shop', 'platform'));
-- รายการชำระของร้าน: ราคาเต็ม + ส่วนลด (amount_thb = ยอดที่ต้องจ่ายจริง)
ALTER TABLE shop_payments ADD COLUMN IF NOT EXISTS promo_code text;
ALTER TABLE shop_payments ADD COLUMN IF NOT EXISTS list_price_thb numeric(10,2);
ALTER TABLE shop_payments ADD COLUMN IF NOT EXISTS discount_thb numeric(10,2) NOT NULL DEFAULT 0;

-- โค้ดแพลตฟอร์มตัวอย่าง (Admin ปิด/แก้ได้ในคอนโซล)
INSERT INTO promo_codes (code, discount_type, discount_value, scope, plan_key, per_user_limit, note)
VALUES ('FOUNDING399', 'FIXED_THB', 191, 'SUBSCRIPTION', 'pro_studio', 12, 'ร้านผู้ก่อตั้ง: Pro Studio เหลือ ฿399/30 วัน (ต่ออายุได้ 12 รอบ)'),
       ('TRIAL1M', 'PERCENT', 100, 'SUBSCRIPTION', NULL, 1, 'ทดลองใช้แพ็กเกจฟรี 1 รอบ (30 วัน) ร้านละครั้ง')
ON CONFLICT (code) DO NOTHING;

-- ── ไฟล์ 3D ของงานในตะกร้า (ลูกค้าที่ล็อกอิน) ──────────────────────────────────────────────────
-- กด "ใส่ตะกร้าไว้ก่อน" → อัปโหลดเก็บไว้ที่นี่ (ไม่ล็อกอิน = เก็บใน IndexedDB ของเบราว์เซอร์)
-- สั่งซื้อแล้วระบบคัดลอกเข้า order_files ให้ร้าน / ไฟล์ที่ค้างเกิน 30 วันถูกลบตอนเปิดเซิร์ฟเวอร์
CREATE TABLE IF NOT EXISTS cart_files (
  id          serial PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token       text NOT NULL UNIQUE,
  name        text NOT NULL,
  format      text NOT NULL CHECK (format IN ('stl', '3mf', 'obj', 'step')),
  original    bytea NOT NULL,
  byte_size   integer NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cart_files_user_idx ON cart_files (user_id, created_at);
DELETE FROM cart_files WHERE created_at < now() - interval '30 days';

-- ============================================================================
-- ตะกร้าของผู้ใช้ที่ล็อกอินแล้ว (server/cart.js) — ผูกกับบัญชีเท่านั้น
--   ยังไม่ล็อกอิน: ตะกร้าอยู่ในคุกกี้ craftnull_guest_cart ของเบราว์เซอร์ (ไม่ลงฐานข้อมูล)
--   ล็อกอิน: เซิร์ฟเวอร์ลบคุกกี้ตะกร้าทิ้ง ไม่รวมของเข้าบัญชี แล้วอ่านตะกร้าจากตารางนี้ WHERE user_id = ผู้ใช้ปัจจุบัน
--   line_key = รหัสรายการจากหน้าเว็บ / snapshot = ข้อมูลทั้งรายการ ณ ตอนใส่ตะกร้า (เซิร์ฟเวอร์คิดราคาใหม่ตอนสั่ง)
-- ============================================================================
CREATE TABLE IF NOT EXISTS cart_items (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  line_key         text NOT NULL,
  item_type        text NOT NULL CHECK (item_type IN ('CUSTOM_PRINT', 'SHOP_PRODUCT')),
  shop_id          text,
  product_id       integer,
  quantity         integer NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 500),
  unit_price_thb   numeric(12,2),
  total_price_thb  numeric(12,2),
  snapshot         jsonb NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, line_key)
);
CREATE INDEX IF NOT EXISTS cart_items_user_idx ON cart_items (user_id);

-- รายการที่บันทึกไว้ (หัวใจ) ของผู้ใช้ที่ล็อกอินแล้ว — แยกตามบัญชีเหมือนตะกร้า
CREATE TABLE IF NOT EXISTS saved_items (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('product', 'work')),
  ref_id      text NOT NULL,
  snapshot    jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, ref_id)
);
CREATE INDEX IF NOT EXISTS saved_items_user_idx ON saved_items (user_id);

-- ============================================================================
-- ที่เก็บไฟล์นอกฐานข้อมูล (server/storage.js) — STORAGE_DRIVER = local (ดิสก์ Pi 5) / s3 (R2, AWS S3)
-- [RULE] แถวหนึ่งต้องมีตัวไฟล์อย่างน้อย 1 ที่: คอลัมน์ bytea (แบบเดิม) หรือ *_key (ไฟล์อยู่นอกฐานข้อมูล)
-- [PROCESS] แถวเก่าที่มี bytea อ่านได้เหมือนเดิม — เปลี่ยน driver แล้วไม่ต้องย้ายข้อมูลเดิมทันที
-- ============================================================================
ALTER TABLE images ADD COLUMN IF NOT EXISTS storage_key text;
ALTER TABLE images ALTER COLUMN bytes DROP NOT NULL;
ALTER TABLE images DROP CONSTRAINT IF EXISTS images_blob_check;
ALTER TABLE images ADD CONSTRAINT images_blob_check CHECK (bytes IS NOT NULL OR storage_key IS NOT NULL);

ALTER TABLE model_files ADD COLUMN IF NOT EXISTS original_key text;
ALTER TABLE model_files ADD COLUMN IF NOT EXISTS preview_key text;
ALTER TABLE model_files ALTER COLUMN original DROP NOT NULL;
ALTER TABLE model_files DROP CONSTRAINT IF EXISTS model_files_blob_check;
ALTER TABLE model_files ADD CONSTRAINT model_files_blob_check CHECK (original IS NOT NULL OR original_key IS NOT NULL);

ALTER TABLE order_files ADD COLUMN IF NOT EXISTS storage_key text;
ALTER TABLE order_files ALTER COLUMN original DROP NOT NULL;
ALTER TABLE order_files DROP CONSTRAINT IF EXISTS order_files_blob_check;
ALTER TABLE order_files ADD CONSTRAINT order_files_blob_check CHECK (original IS NOT NULL OR storage_key IS NOT NULL);

ALTER TABLE cart_files ADD COLUMN IF NOT EXISTS storage_key text;
ALTER TABLE cart_files ALTER COLUMN original DROP NOT NULL;
ALTER TABLE cart_files DROP CONSTRAINT IF EXISTS cart_files_blob_check;
ALTER TABLE cart_files ADD CONSTRAINT cart_files_blob_check CHECK (original IS NOT NULL OR storage_key IS NOT NULL);

-- ── สัดส่วนเงินพักกลางต่อคำสั่งซื้อ (src/lib/escrow.js) ──────────────────────────────
-- escrow_upfront_pct = % ที่ปล่อยให้ร้านตอนเริ่มพิมพ์ (20–50) ส่วนที่เหลือปล่อยตอนลูกค้ารับของ
-- ล็อกไว้ตอนสร้างคำสั่งซื้อตามระดับร้านในขณะนั้น / คำสั่งซื้อเก่าก่อนมีช่องนี้ = 50 แบบเดิม
ALTER TABLE orders ADD COLUMN IF NOT EXISTS escrow_upfront_pct smallint NOT NULL DEFAULT 50;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_escrow_upfront_check;
ALTER TABLE orders ADD CONSTRAINT orders_escrow_upfront_check CHECK (escrow_upfront_pct BETWEEN 20 AND 50);

-- ── หน้า "เกี่ยวกับเรา" ของร้าน (server/storefront.js) ─────────────────────────────────
-- { story, experience, specialties[], qc_standard, warranty, shipping_policy } — ร้านกรอกเองในแถบตกแต่งหน้าร้าน
ALTER TABLE shops ADD COLUMN IF NOT EXISTS about jsonb NOT NULL DEFAULT '{}'::jsonb;

-- ── Boost Credits: ดันการมองเห็นร้าน (server/boost.js) ─────────────────────────────────
-- boost_credits   เครดิตคงเหลือ (ได้จากแพ็กเกจทุกครั้งที่จ่าย + ซื้อเพิ่มด้วย QR) / is_boost_active = ร้านเปิดสวิตช์ดันร้าน
-- [RULE] เปิด Boost + เครดิตพอ → คะแนนแนะนำ +7 / ลูกค้ากดเลือกร้าน = หัก 2 เครดิต (คนเดิมร้านเดิมหักได้ 1 ครั้งต่อ 24 ชม.)
ALTER TABLE shops ADD COLUMN IF NOT EXISTS boost_credits integer NOT NULL DEFAULT 0;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS is_boost_active boolean NOT NULL DEFAULT false;
ALTER TABLE shops DROP CONSTRAINT IF EXISTS shops_boost_credits_check;
ALTER TABLE shops ADD CONSTRAINT shops_boost_credits_check CHECK (boost_credits >= 0);
CREATE TABLE IF NOT EXISTS boost_transactions (
  id             serial PRIMARY KEY,
  shop_id        text NOT NULL REFERENCES shops(shop_code) ON DELETE CASCADE,
  type           text NOT NULL CHECK (type IN ('SUBSCRIPTION_GRANT', 'TOPUP_PURCHASE', 'CLICK_SPEND')),
  credits_delta  integer NOT NULL,                  -- + ได้เครดิต / − ใช้เครดิต
  amount_thb     numeric(10,2) NOT NULL DEFAULT 0,  -- เงินที่จ่าย (ซื้อเพิ่ม) / 0 = ได้จากแพ็กเกจหรือถูกหัก
  viewer_key     text,                              -- CLICK_SPEND: แฮชของผู้ซื้อ (ไม่เก็บตัวตนจริง) ไว้กันกดซ้ำ
  source         text NOT NULL DEFAULT '',          -- quote / explore / รหัสการจ่ายเงิน
  ip_key         text,                              -- CLICK_SPEND: แฮชของ IP (กันล้างคุกกี้แล้วกดซ้ำเพื่อเผาเครดิตร้านคู่แข่ง)
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS boost_tx_shop_idx ON boost_transactions (shop_id, created_at);
CREATE INDEX IF NOT EXISTS boost_tx_click_idx ON boost_transactions (shop_id, viewer_key, created_at) WHERE type = 'CLICK_SPEND';
-- ซื้อแพ็กเครดิตจ่ายผ่าน QR ระบบเดียวกับแพ็กเกจ (purpose boost_50 / boost_199 / boost_499)
ALTER TABLE shop_payments DROP CONSTRAINT IF EXISTS shop_payments_purpose_check;
ALTER TABLE shop_payments ADD CONSTRAINT shop_payments_purpose_check
  CHECK (purpose IN ('plan_starter', 'plan_pro_studio', 'wallet', 'boost_50', 'boost_199', 'boost_499'));
-- สถานะรายการจ่ายของร้าน: expired = ค้างเกิน 30 นาทีไม่ได้จ่าย (server/shop-payment-expiry.js)
ALTER TABLE shop_payments DROP CONSTRAINT IF EXISTS shop_payments_status_check;
ALTER TABLE shop_payments ADD CONSTRAINT shop_payments_status_check CHECK (status IN ('pending', 'paid', 'cancelled', 'expired'));

-- หลักฐานการยอมรับเงื่อนไข (Clickwrap) — server/terms-consent.js · ฉบับ = LEGAL_ENTITY.version (src/lib/legal-config.js)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS terms_version text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;
ALTER TABLE shops  ADD COLUMN IF NOT EXISTS terms_version text;
ALTER TABLE shops  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;
-- ลบไฟล์ 3D ลูกค้าแล้วเมื่อไร (server/file-retention.js) — NULL = ยังไม่ลบ
ALTER TABLE orders ADD COLUMN IF NOT EXISTS files_purged_at timestamptz;

-- ยืนยันรับสินค้าอัตโนมัติ 7 วันหลังร้านแจ้งจัดส่ง + ลูกค้าแจ้งปัญหา (server/order-release.js)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipped_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS dispute_opened_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS dispute_reason text;
-- ข้อมูลเก่า: เติมเวลาจัดส่งจากประวัติ (รันซ้ำได้ — เติมเฉพาะแถวที่ยังว่าง)
UPDATE orders o SET shipped_at = (SELECT max(e.created_at) FROM order_events e WHERE e.order_id = o.id AND e.status = 'shipped')
 WHERE o.status IN ('shipped', 'completed_paid_100') AND o.shipped_at IS NULL;
-- ผลตัดสินเรื่องแจ้งปัญหาโดยแอดมิน (server/disputes.js): RELEASE = ปล่อยเงินให้ร้าน / REFUND = คืนเงินลูกค้า
ALTER TABLE orders ADD COLUMN IF NOT EXISTS dispute_resolution text CHECK (dispute_resolution IN ('RELEASE', 'REFUND'));
ALTER TABLE orders ADD COLUMN IF NOT EXISTS dispute_resolved_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS dispute_resolved_by integer REFERENCES users(id);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS dispute_note text;

-- โมเดล 3D ที่หมุนในการ์ดหน้าแรก (server/site-hero.js) — แถวเดียว id = 1 / ไม่มีแถว = วาดเคสเซ็นเซอร์ smart_sensor_housing_v3.step จากโค้ด
-- [RULE] เก็บเมชแสดงผล CNM1 (mesh_bytes เมื่อ STORAGE_DRIVER=db, ไม่งั้น mesh_key ในคลังไฟล์) ไม่เก็บไฟล์ต้นฉบับ
CREATE TABLE IF NOT EXISTS site_hero_config (
  id                smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  display_file_name text NOT NULL,                 -- ชื่อไฟล์ที่แสดงบนหัวการ์ด (ชื่อที่แอดมินอัปโหลด/แก้)
  dim_x_mm          real NOT NULL CHECK (dim_x_mm > 0),
  dim_y_mm          real NOT NULL CHECK (dim_y_mm > 0),
  dim_z_mm          real NOT NULL CHECK (dim_z_mm > 0),
  default_material  text NOT NULL DEFAULT 'PETG' CHECK (default_material IN ('PLA Matte', 'PETG', 'Resin')),
  mesh_bytes        bytea,
  mesh_key          text,
  updated_at        timestamptz NOT NULL DEFAULT now(),
  updated_by        integer REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT site_hero_mesh_check CHECK (mesh_bytes IS NOT NULL OR mesh_key IS NOT NULL)
);

-- ============================================================================
-- Collab: ลูกค้าอนุญาตให้ร้านโชว์งานของตน แลกโค้ดส่วนลด (server/collab.js)
--   orders.allow_portfolio_showcase  ลูกค้ายินยอมแล้ว (ถอนผ่านหน้าเว็บไม่ได้)
--   orders.collab_display_name       ชื่อที่ลูกค้าเลือกให้แสดง (ชื่อโปรไฟล์ หรือ "User #id")
--   orders.collab_reward_code        โค้ดส่วนลดที่ได้ (promo_codes.code ของร้านนั้น ใช้ครั้งเดียว)
--   showcase_items.source_order_id   ผลงานที่มาจากออเดอร์นี้ (1 ออเดอร์ = 1 ผลงาน)
-- ============================================================================
ALTER TABLE orders ADD COLUMN IF NOT EXISTS allow_portfolio_showcase boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS collab_display_name text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS collab_reward_code text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS collab_consented_at timestamptz;
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS source_order_id integer UNIQUE REFERENCES orders(id) ON DELETE SET NULL;
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS is_customer_collab boolean NOT NULL DEFAULT false;
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS collab_credit_name text;
CREATE INDEX IF NOT EXISTS orders_collab_idx ON orders (shop_code) WHERE allow_portfolio_showcase;

-- ============================================================================
-- หมวดหมู่ผลงาน (server/categories.js) — ค่าเริ่มต้น 4 หมวด + ร้าน/ผู้ใช้เพิ่มเองได้
--   [RULE] ชื่อซ้ำไม่ได้แบบไม่สนตัวพิมพ์เล็ก-ใหญ่ (unique index บน lower(name))
-- ============================================================================
CREATE TABLE IF NOT EXISTS portfolio_categories (
  id                  serial PRIMARY KEY,
  name                text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 40),
  slug                text NOT NULL,
  created_by_user_id  integer REFERENCES users(id) ON DELETE SET NULL,
  is_default          boolean NOT NULL DEFAULT false,
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS portfolio_categories_name_idx ON portfolio_categories (lower(name));
INSERT INTO portfolio_categories (name, slug, is_default) VALUES
  ('Smart Home', 'smart-home', true), ('อะไหล่วิศวกรรม', 'engineering-parts', true),
  ('Mixed Media', 'mixed-media', true), ('โมเดลตั้งโชว์', 'display-models', true)
ON CONFLICT DO NOTHING;

-- ============================================================================
-- อายุคำขอ Collab (server/collab.js) — นับ 7 วันเฉพาะ "รอร้านกดรับ" เท่านั้น
--   orders.showcase_status: PENDING_REVIEW (ลูกค้าอนุญาตแล้ว รอร้านกดรับ) → PUBLISHED (โชว์ถาวร) · EXPIRED (ร้านไม่กดรับใน 7 วัน)
--   showcase_items.showcase_status (เฉพาะงาน Collab): PUBLISHED / HIDDEN (ร้านซ่อนเอง)
--   orders.collab_pending_expires_at = เวลาที่ลูกค้าอนุญาต + 7 วัน · กดรับแล้ว = NULL
--   [RULE] ผลงานที่เผยแพร่แล้ว และผลงานที่ร้านอัปโหลดเอง ไม่มีวันหมดอายุ · showcase_expires_at เลิกใช้ (เป็น NULL เสมอ)
-- ============================================================================
ALTER TABLE orders ADD COLUMN IF NOT EXISTS showcase_published_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS showcase_expires_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS showcase_status text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS collab_pending_expires_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS allow_external_shop_print boolean NOT NULL DEFAULT false;   -- ให้ร้านอื่นรับพิมพ์แบบนี้ (ลูกค้าเลือก) → คัดลอกไปผลงานตอนเผยแพร่
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS collab_consented_at timestamptz;
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS showcase_published_at timestamptz;
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS showcase_expires_at timestamptz;
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS showcase_status text;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_showcase_status_check;
ALTER TABLE showcase_items DROP CONSTRAINT IF EXISTS showcase_items_showcase_status_check;
-- แปลงข้อมูลเดิม: ผลงาน Collab ที่เคยหมดเวลา 7 วัน กลับมาโชว์ (ร้านซ่อนเอง = ยังซ่อน)
UPDATE showcase_items SET showcase_status = CASE WHEN is_public THEN 'PUBLISHED' ELSE 'HIDDEN' END,
    showcase_published_at = COALESCE(showcase_published_at, created_at), showcase_expires_at = NULL
  WHERE is_customer_collab AND (showcase_status IS NULL OR showcase_status NOT IN ('PUBLISHED', 'HIDDEN') OR showcase_published_at IS NULL OR showcase_expires_at IS NOT NULL);
UPDATE orders o SET showcase_status = 'PUBLISHED', showcase_published_at = i.showcase_published_at
  FROM showcase_items i WHERE i.source_order_id = o.id AND (o.showcase_status IS DISTINCT FROM 'PUBLISHED' OR o.showcase_published_at IS NULL);
UPDATE orders SET showcase_status = 'PUBLISHED' WHERE showcase_published_at IS NOT NULL AND showcase_status <> 'PUBLISHED';   -- เคยเผยแพร่แล้วร้านลบเอง
UPDATE orders SET showcase_status = 'PENDING_REVIEW' WHERE allow_portfolio_showcase AND (showcase_status IS NULL OR showcase_status = 'PENDING_PUBLISH');
UPDATE orders SET collab_pending_expires_at = COALESCE(collab_consented_at, now()) + interval '7 days' WHERE showcase_status = 'PENDING_REVIEW' AND collab_pending_expires_at IS NULL;
UPDATE orders SET collab_pending_expires_at = NULL, showcase_expires_at = NULL WHERE showcase_status = 'PUBLISHED' AND (collab_pending_expires_at IS NOT NULL OR showcase_expires_at IS NOT NULL);
ALTER TABLE orders ADD CONSTRAINT orders_showcase_status_check CHECK (showcase_status IN ('PENDING_REVIEW', 'PUBLISHED', 'EXPIRED'));
ALTER TABLE showcase_items ADD CONSTRAINT showcase_items_showcase_status_check CHECK (showcase_status IN ('PUBLISHED', 'HIDDEN'));
CREATE INDEX IF NOT EXISTS orders_collab_pending_idx ON orders (collab_pending_expires_at) WHERE showcase_status = 'PENDING_REVIEW';

-- ============================================================================
-- ลูกค้า / บริษัทผู้สั่งผลิต (Featured Client) ที่ผูกกับผลงาน — server/clients.js
--   client_status: PENDING ร้านเสนอ (ยังไม่โชว์) · VERIFIED ผู้ดูแลตรวจแล้ว (โชว์สาธารณะ) · REJECTED ไม่ผ่าน · NULL ไม่ได้ระบุ
--   client_shop_code มีค่า = ชื่อ/โลโก้อ่านสดจากร้านนั้น · is_featured_client ตั้งได้เฉพาะผู้ดูแล
-- ============================================================================
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS client_user_id integer REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS client_shop_code text REFERENCES shops(shop_code) ON DELETE SET NULL;
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS client_company_name text;
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS client_logo_url text;
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS client_industry_tag text;
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS client_website_url text;
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS client_bio text;
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS client_status text CHECK (client_status IN ('PENDING', 'VERIFIED', 'REJECTED'));
ALTER TABLE showcase_items ADD COLUMN IF NOT EXISTS is_featured_client boolean NOT NULL DEFAULT false;

-- ============================================================================
-- นักออกแบบ + สแกน 3 มิติ (Beta) และโครงสำหรับงานในอนาคต (CNC / เลเซอร์ · แพลตฟอร์มฟรีแลนซ์ · ร้านจ้างร้าน · AI สร้างโมเดล)
--   designer_profiles (1 ผู้ใช้ = 1 โปรไฟล์, ผูกร้านได้ 1 ร้าน) · design_requests (บรีฟลูกค้า) → orders
--   shop_capabilities (เครื่องที่ไม่ใช่เครื่องพิมพ์ 3 มิติ) · shop_collab_tasks (ร้าน A จ้างร้าน B ทำงานย่อย)
--   [RULE] เพิ่มตารางใหม่เท่านั้น ไม่แก้ users / shops / orders · id เป็น uuid, รหัสที่อ้างถึงใช้ชนิดเดียวกับตารางเดิม
--   [RULE] คอลัมน์ *_json เป็นข้อมูลเสริมที่ขยายได้ ห้ามเก็บรหัสผ่าน / token ของแพลตฟอร์มอื่น
-- ============================================================================
CREATE TABLE IF NOT EXISTS designer_profiles (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  integer NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  shop_code                text UNIQUE REFERENCES shops(shop_code) ON DELETE SET NULL,   -- มีค่า = สตูดิโอออกแบบ + พิมพ์ในร้านเดียว
  display_name             text NOT NULL,
  bio                      varchar(160),
  province_name            text,                                  -- ใช้จับคู่งานสแกนที่ต้องส่งชิ้นงานจริง
  capabilities             text[] NOT NULL DEFAULT '{}',
  starting_price_thb       numeric(10,2) CHECK (starting_price_thb >= 0),
  is_accepting_jobs        boolean NOT NULL DEFAULT true,
  line_url                 text,
  fastwork_url             text,
  external_platforms_json  jsonb,   -- [{ platform: 'fastwork' | 'fiverr' | 'upwork', profileUrl, externalId, verified }]
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT designer_profiles_capabilities_check CHECK (capabilities <@ ARRAY['3D_MODELING', 'CAD_PARTS', '3D_SCANNING'])
);
CREATE INDEX IF NOT EXISTS designer_profiles_capabilities_idx ON designer_profiles USING gin (capabilities);
CREATE INDEX IF NOT EXISTS designer_profiles_province_idx ON designer_profiles (province_name) WHERE is_accepting_jobs;

CREATE TABLE IF NOT EXISTS design_requests (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id           integer REFERENCES users(id) ON DELETE SET NULL,   -- NULL = ผู้เยี่ยมชม (ใช้ guest_contact)
  guest_contact         text,                                  -- ข้อมูลส่วนตัว: LINE / เบอร์ / อีเมล ห้ามส่งออกหน้าสาธารณะ
  service_category      text NOT NULL,
  prompt_text           text NOT NULL,
  reference_image_urls  text[] NOT NULL DEFAULT '{}',
  optional_specs_json   jsonb,   -- { dimensionsMm, provinceName, budgetThb, targetTechnology }
  ai_analysis_json      jsonb,   -- สเปกที่ AI สรุป วัสดุแนะนำ ความยาก และไฟล์ .stl/.step ที่สร้างในอนาคต
  matched_designer_ids  uuid[] NOT NULL DEFAULT '{}',          -- designer_profiles.id (อาร์เรย์ทำ FK ไม่ได้ → ตอนอ่านต้องข้ามโปรไฟล์ที่ถูกลบ)
  converted_order_id    integer REFERENCES orders(id) ON DELETE SET NULL,
  status                text NOT NULL DEFAULT 'OPEN',
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT design_requests_category_check CHECK (service_category IN ('3D_MODELING', 'CAD_PARTS', '3D_SCANNING', 'CNC_MACHINING', 'AI_PROMPT_TO_3D')),
  CONSTRAINT design_requests_status_check CHECK (status IN ('OPEN', 'MATCHED', 'IN_PROGRESS', 'COMPLETED'))
);
CREATE INDEX IF NOT EXISTS design_requests_status_idx ON design_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS design_requests_customer_idx ON design_requests (customer_id);
CREATE INDEX IF NOT EXISTS design_requests_order_idx ON design_requests (converted_order_id);
CREATE INDEX IF NOT EXISTS design_requests_matched_idx ON design_requests USING gin (matched_designer_ids);

CREATE TABLE IF NOT EXISTS shop_capabilities (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_code      text NOT NULL REFERENCES shops(shop_code) ON DELETE CASCADE,
  tech_category  text NOT NULL,
  machine_model  text NOT NULL,          -- เช่น 'EinScan Pro HD', 'CNC 3-Axis 6040', 'xTool M2'
  specs_json     jsonb,                  -- { workAreaMm, accuracyMm, supportedMaterials }
  is_active      boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shop_capabilities_tech_check CHECK (tech_category IN ('3D_SCANNING', 'CNC_MILLING', 'LASER_CUTTING', 'FINISHING'))
);
CREATE INDEX IF NOT EXISTS shop_capabilities_shop_idx ON shop_capabilities (shop_code);
CREATE INDEX IF NOT EXISTS shop_capabilities_tech_idx ON shop_capabilities (tech_category) WHERE is_active;

CREATE TABLE IF NOT EXISTS shop_collab_tasks (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_order_id       integer REFERENCES orders(id) ON DELETE SET NULL,
  requester_shop_code   text NOT NULL REFERENCES shops(shop_code) ON DELETE RESTRICT,   -- ร้าน A (มีเรื่องเงิน ลบร้านทิ้งไม่ได้ เหมือน orders)
  provider_shop_code    text REFERENCES shops(shop_code) ON DELETE SET NULL,            -- ร้าน B · NULL = ยังไม่มีร้านรับ
  task_type             text NOT NULL,
  brief_notes           text NOT NULL,
  attachment_urls       text[] NOT NULL DEFAULT '{}',
  deliverable_file_url  text,            -- key ใน storage ส่วนตัว ไม่ใช่ลิงก์สาธารณะ (ให้โหลดผ่านลิงก์ชั่วคราวเท่านั้น)
  agreed_price_thb      numeric(10,2) CHECK (agreed_price_thb >= 0),
  status                text NOT NULL DEFAULT 'REQUESTED',
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shop_collab_tasks_type_check CHECK (task_type IN ('3D_SCAN_TO_CAD', 'CNC_SUBPART', 'OVERFLOW_PRINT', 'LASER_CUT')),
  CONSTRAINT shop_collab_tasks_status_check CHECK (status IN ('DRAFT', 'REQUESTED', 'IN_PROGRESS', 'DELIVERED', 'COMPLETED')),
  CONSTRAINT shop_collab_tasks_shops_check CHECK (provider_shop_code <> requester_shop_code)   -- จ้างร้านตัวเองไม่ได้
);
CREATE INDEX IF NOT EXISTS shop_collab_tasks_requester_idx ON shop_collab_tasks (requester_shop_code, status);
CREATE INDEX IF NOT EXISTS shop_collab_tasks_provider_idx ON shop_collab_tasks (provider_shop_code, status);
CREATE INDEX IF NOT EXISTS shop_collab_tasks_order_idx ON shop_collab_tasks (parent_order_id);

-- ฐานข้อมูลที่เคยสร้างตารางด้วยชื่อค่าแบบเดิม → แปลงค่าแล้วเปลี่ยนเงื่อนไข (ทำครั้งเดียว รันซ้ำไม่มีผล)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'designer_profiles_capabilities_check' AND pg_get_constraintdef(oid) LIKE '%CAD_ENGINEERING%') THEN
    ALTER TABLE designer_profiles DROP CONSTRAINT designer_profiles_capabilities_check;
    UPDATE designer_profiles SET capabilities = array_remove(array_replace(capabilities, 'CAD_ENGINEERING', 'CAD_PARTS'), 'CNC_PROGRAMMING');
    ALTER TABLE designer_profiles ADD CONSTRAINT designer_profiles_capabilities_check CHECK (capabilities <@ ARRAY['3D_MODELING', 'CAD_PARTS', '3D_SCANNING']);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shop_collab_tasks_type_check' AND pg_get_constraintdef(oid) LIKE '%CNC_PART%') THEN
    ALTER TABLE shop_collab_tasks DROP CONSTRAINT shop_collab_tasks_type_check, DROP CONSTRAINT shop_collab_tasks_status_check;
    UPDATE shop_collab_tasks SET status = CASE status WHEN 'ACCEPTED' THEN 'IN_PROGRESS' ELSE status END,
      task_type = CASE task_type WHEN 'CNC_PART' THEN 'CNC_SUBPART' WHEN 'CAD_DESIGN' THEN '3D_SCAN_TO_CAD' ELSE task_type END;
    ALTER TABLE shop_collab_tasks
      ADD CONSTRAINT shop_collab_tasks_type_check CHECK (task_type IN ('3D_SCAN_TO_CAD', 'CNC_SUBPART', 'OVERFLOW_PRINT', 'LASER_CUT')),
      ADD CONSTRAINT shop_collab_tasks_status_check CHECK (status IN ('DRAFT', 'REQUESTED', 'IN_PROGRESS', 'DELIVERED', 'COMPLETED'));
  END IF;
END $$;

-- ============================================================================
-- งาน CNC (เร็วๆ นี้): ระดับเครื่อง + วัสดุอ้างอิง ใช้โดย server/cnc.js · รายชื่อผู้สนใจ
--   [RULE] ราคา / ความเร็วตัดที่ใส่ตั้งต้นเป็นตัวเลขประมาณ ยังไม่ยืนยันกับร้านจริง → ไม่แสดงต่อสาธารณะ แก้ในตารางก่อนเปิดใช้
-- ============================================================================
CREATE TABLE IF NOT EXISTS cnc_machine_classes (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tier_code            text NOT NULL UNIQUE CHECK (tier_code IN ('CLASS_1_DESKTOP', 'CLASS_2_PROSUMER', 'CLASS_3_ROUTER', 'CLASS_4_INDUSTRIAL')),
  name_th              text NOT NULL,
  example_machines     text NOT NULL,
  hourly_rate_min_thb  numeric(10,2) NOT NULL CHECK (hourly_rate_min_thb >= 0),
  hourly_rate_max_thb  numeric(10,2) NOT NULL,
  supported_materials  text[] NOT NULL DEFAULT '{}',       -- cnc_material_baselines.material_code
  CONSTRAINT cnc_machine_classes_rate_check CHECK (hourly_rate_max_thb >= hourly_rate_min_thb)
);
CREATE TABLE IF NOT EXISTS cnc_material_baselines (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  material_code            text NOT NULL UNIQUE CHECK (material_code IN ('ACRYLIC_3MM', 'PLYWOOD_10MM', 'ALUMINUM_6061', 'POM_DELRIN')),
  name_th                  text NOT NULL,
  thickness_mm             numeric(6,2) NOT NULL CHECK (thickness_mm > 0),   -- ความหนาแผ่นที่ราคาอ้างถึง ใช้หาจำนวนรอบกัด
  sheet_price_per_sqm_thb  numeric(10,2) NOT NULL CHECK (sheet_price_per_sqm_thb >= 0),
  feed_rate_mm_per_min     integer NOT NULL CHECK (feed_rate_mm_per_min > 0),
  pass_depth_mm            numeric(6,2) NOT NULL CHECK (pass_depth_mm > 0)
);
INSERT INTO cnc_machine_classes (tier_code, name_th, example_machines, hourly_rate_min_thb, hourly_rate_max_thb, supported_materials) VALUES
  ('CLASS_1_DESKTOP',    'ตั้งโต๊ะ (Desktop Hobby)',      'CNC 3018, Genmitsu 4040',          100,  200, ARRAY['ACRYLIC_3MM', 'PLYWOOD_10MM']),
  ('CLASS_2_PROSUMER',   'กึ่งมืออาชีพ (Prosumer)',       'Shapeoko, Onefinity',              250,  450, ARRAY['ACRYLIC_3MM', 'PLYWOOD_10MM', 'POM_DELRIN', 'ALUMINUM_6061']),
  ('CLASS_3_ROUTER',     'เราเตอร์แผ่นใหญ่ (CNC Router)', 'CNC Router 1325 (1300 × 2500 mm)', 400,  800, ARRAY['ACRYLIC_3MM', 'PLYWOOD_10MM', 'POM_DELRIN']),
  ('CLASS_4_INDUSTRIAL', 'อุตสาหกรรม (Industrial VMC)',   'Haas VF-2, Brother Speedio',       900, 1800, ARRAY['ALUMINUM_6061', 'POM_DELRIN'])
ON CONFLICT (tier_code) DO NOTHING;
INSERT INTO cnc_material_baselines (material_code, name_th, thickness_mm, sheet_price_per_sqm_thb, feed_rate_mm_per_min, pass_depth_mm) VALUES
  ('ACRYLIC_3MM',   'อะคริลิก 3 mm',         3,   900, 1200, 1.5),
  ('PLYWOOD_10MM',  'ไม้อัด / ไม้เนื้อแข็ง 10 mm', 10,  450, 2000, 4),
  ('ALUMINUM_6061', 'อะลูมิเนียม 6061',       6,  3500,  400, 0.5),
  ('POM_DELRIN',    'POM (Delrin)',          6,  2800, 1200, 1.5)
ON CONFLICT (material_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS cnc_waitlist_leads (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                integer REFERENCES users(id) ON DELETE SET NULL,
  contact_line_or_email  text NOT NULL,                    -- ข้อมูลส่วนตัว ใช้ติดต่อกลับเท่านั้น
  material_interest      text NOT NULL,
  project_notes          text NOT NULL DEFAULT '',
  attachment_url         text,                             -- key ใน private/leads ไม่ใช่ลิงก์สาธารณะ
  created_at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cnc_waitlist_leads_created_idx ON cnc_waitlist_leads (created_at DESC);

-- ============================================================================
-- เครือข่ายพันธมิตร (เร็วๆ นี้): พันธมิตรที่ประกาศแล้ว + ผู้สนใจที่กรอกฟอร์ม (server/alliance.js)
--   [RULE] alliance_partners แสดงต่อสาธารณะ → ทีมงานเพิ่มเองเมื่อตกลงกันจริงแล้ว ฟอร์มจากคนนอกลง alliance_interest_leads เท่านั้น
-- ============================================================================
CREATE TABLE IF NOT EXISTS alliance_partners (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                text NOT NULL,
  partner_type        text NOT NULL CHECK (partner_type IN ('FREELANCE_PLATFORM', 'CNC_WORKSHOP', '3D_SCAN_STUDIO', 'MATERIAL_SUPPLIER')),
  website_url         text CHECK (website_url LIKE 'https://%'),
  logo_url            text,
  integration_status  text NOT NULL DEFAULT 'COMING_SOON' CHECK (integration_status IN ('COMING_SOON', 'BETA', 'ACTIVE')),
  description_th      text NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS alliance_interest_leads (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       integer REFERENCES users(id) ON DELETE SET NULL,
  org_name      text NOT NULL,
  partner_type  text NOT NULL CHECK (partner_type IN ('FREELANCE_PLATFORM', 'CNC_WORKSHOP', '3D_SCAN_STUDIO', 'MATERIAL_SUPPLIER')),
  contact       text NOT NULL,                             -- ข้อมูลส่วนตัว ใช้ติดต่อกลับเท่านั้น
  notes         text NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS alliance_interest_leads_created_idx ON alliance_interest_leads (created_at DESC);

-- ============================================================================
-- ความสนใจของลูกค้า + ฟีดส่วนตัวหน้า /explore (server/onboarding.js, server/explore-ranker.js)
--   [RULE] บัญชีที่มีอยู่ก่อน = ถือว่าผ่านหน้าต้อนรับแล้ว (DEFAULT true ตอนเพิ่มช่อง) บัญชีสมัครใหม่ = false
--          รันซ้ำได้: ช่องมีแล้ว ADD COLUMN ไม่ทำอะไร ค่าของผู้ใช้จึงไม่ถูกทับ
--   preferred_categories  ที่ลูกค้าเลือกเอง · preferred_materials  ระบบจำจากของที่ใส่ตะกร้า
--   ai_affinity           น้ำหนักความสนใจต่อหมวด เพิ่มเมื่อดู/ใส่ตะกร้า เช่น { "SMART_HOME": 1.5 }
-- ============================================================================
ALTER TABLE users ADD COLUMN IF NOT EXISTS onboarding_completed boolean NOT NULL DEFAULT true;
ALTER TABLE users ALTER COLUMN onboarding_completed SET DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS preferred_categories text[] NOT NULL DEFAULT '{}';
ALTER TABLE users ADD COLUMN IF NOT EXISTS preferred_materials  text[] NOT NULL DEFAULT '{}';
ALTER TABLE users ADD COLUMN IF NOT EXISTS ai_affinity jsonb NOT NULL DEFAULT '{}'::jsonb;
-- ชนิดที่อยู่: ของลูกค้า / ของร้าน (แถวของร้านสร้างโดย shops_sync_address)
ALTER TABLE addresses ADD COLUMN IF NOT EXISTS address_type text NOT NULL DEFAULT 'CUSTOMER_SHIPPING';
UPDATE addresses SET address_type = 'SHOP' WHERE shop_code IS NOT NULL AND address_type <> 'SHOP';
ALTER TABLE addresses DROP CONSTRAINT IF EXISTS addresses_type_check;
ALTER TABLE addresses ADD CONSTRAINT addresses_type_check CHECK (address_type IN ('CUSTOMER_SHIPPING', 'SHOP'));
