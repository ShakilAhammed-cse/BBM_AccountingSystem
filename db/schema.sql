CREATE TABLE IF NOT EXISTS users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, email text NOT NULL UNIQUE,
 password_hash text NOT NULL, role text NOT NULL CHECK(role IN ('owner','admin','staff')),
 active boolean NOT NULL DEFAULT true, permissions jsonb NOT NULL DEFAULT '{}', phone text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS login_attempts (key text PRIMARY KEY, attempts integer NOT NULL DEFAULT 0, reset_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS products (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, category text NOT NULL DEFAULT '', active boolean NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS custom_fields (
 id text PRIMARY KEY, label text NOT NULL, type text NOT NULL CHECK(type IN ('text','number','select','date')),
 required boolean NOT NULL DEFAULT false, enabled boolean NOT NULL DEFAULT true, options jsonb NOT NULL DEFAULT '[]',
 roles jsonb NOT NULL DEFAULT '["owner","admin","staff"]', builtin boolean NOT NULL DEFAULT false
);
INSERT INTO custom_fields(id,label,type,required,builtin) VALUES
 ('date','তারিখ','date',true,true),('customer','নাম','text',true,true),('phone','মোবাইল নম্বর','text',false,true),
 ('product','পণ্যের বিবরণ','text',true,true),('purchase','ক্রয়মূল্য','number',true,true),
 ('extra','অতিরিক্ত খরচ','number',true,true),('sale','বিক্রয়মূল্য','number',true,true),('notes','মন্তব্য','text',false,true)
 ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS transactions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), date date NOT NULL, customer text NOT NULL, phone text NOT NULL DEFAULT '',
 product text NOT NULL, purchase bigint NOT NULL CHECK(purchase >= 0), extra bigint NOT NULL CHECK(extra >= 0), sale bigint NOT NULL CHECK(sale >= 0),
 profit bigint GENERATED ALWAYS AS (sale-purchase-extra) STORED, notes text NOT NULL DEFAULT '', custom jsonb NOT NULL DEFAULT '{}',
 created_by uuid NOT NULL REFERENCES users(id), updated_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, version integer NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS transactions_date_idx ON transactions(date DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS transactions_creator_idx ON transactions(created_by,date DESC);
CREATE TABLE IF NOT EXISTS salaries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id), month date NOT NULL CHECK(extract(day from month)=1),
 amount bigint NOT NULL CHECK(amount>=0), paid boolean NOT NULL DEFAULT false, notes text NOT NULL DEFAULT '',
 updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,month)
);
CREATE TABLE IF NOT EXISTS expenses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), date date NOT NULL, title text NOT NULL, amount bigint NOT NULL CHECK(amount>=0),
 kind text NOT NULL CHECK(kind IN ('business','unaccounted')), created_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS audit_logs (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor uuid REFERENCES users(id), action text NOT NULL,
 entity text NOT NULL, entity_id text NOT NULL, before_data jsonb, after_data jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS settings (id text PRIMARY KEY, value jsonb NOT NULL);
INSERT INTO settings(id,value) VALUES ('business','{"name":"বাংলা বিজনেস","subtitle":"ব্যবসার প্রতিটি হিসাব, এক জায়গায়"}') ON CONFLICT DO NOTHING;

-- Additive migration for multi-shop support. Existing transactions and expenses
-- intentionally remain unassigned (NULL) for owner review.
CREATE TABLE IF NOT EXISTS shops (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL UNIQUE,
 address text NOT NULL DEFAULT '',
 phone text NOT NULL DEFAULT '',
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS shop_staff (
 shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 slot smallint NOT NULL CHECK(slot IN (1,2)),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(shop_id,slot),
 UNIQUE(shop_id,user_id)
);
CREATE INDEX IF NOT EXISTS shop_staff_user_idx ON shop_staff(user_id);
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS shop_id uuid REFERENCES shops(id) ON DELETE RESTRICT;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS shop_id uuid REFERENCES shops(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS transactions_shop_date_idx ON transactions(shop_id,date DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS expenses_shop_date_idx ON expenses(shop_id,date DESC);
