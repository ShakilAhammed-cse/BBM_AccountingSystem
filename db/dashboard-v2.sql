-- Additive migration for the redesigned dashboard: order details, two more order
-- statuses, a general income/expense ledger, attendance and monthly pay details.
-- No existing value is changed or removed.

-- 1. Order status gains Pending and Shipped. New orders still default to Confirmed.
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_order_status_check;
ALTER TABLE transactions ADD CONSTRAINT transactions_order_status_check
  CHECK (order_status IN ('pending','confirmed','shipped','delivered','returned','cancelled'));

-- 2. Order details. `sale` stays the full selling price (quantity * unit_price + delivery_charge)
--    and `extra` stays the full extra cost (courier_fee included), so profit keeps its meaning.
--    Old orders keep quantity and unit_price NULL.
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS address text NOT NULL DEFAULT '';
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS quantity integer CHECK (quantity > 0);
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS unit_price bigint CHECK (unit_price >= 0);
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS delivery_charge bigint NOT NULL DEFAULT 0 CHECK (delivery_charge >= 0);
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS courier text NOT NULL DEFAULT '';
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS courier_fee bigint NOT NULL DEFAULT 0 CHECK (courier_fee >= 0);
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS advance bigint NOT NULL DEFAULT 0 CHECK (advance >= 0);
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS delivered_on date;

-- 3. Manual ledger entries. Every row saved before this is an expense.
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS entry_no bigserial;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS type text NOT NULL DEFAULT 'expense'
  CHECK (type IN ('expense','purchase','income','sale'));
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT '';
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT '';
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS staff_id uuid REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

-- 4. Staff details and monthly pay.
ALTER TABLE users ADD COLUMN IF NOT EXISTS job_title text NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS monthly_salary bigint NOT NULL DEFAULT 0 CHECK (monthly_salary >= 0);
ALTER TABLE users ADD COLUMN IF NOT EXISTS joined_on date;
ALTER TABLE salaries ADD COLUMN IF NOT EXISTS bonus bigint NOT NULL DEFAULT 0 CHECK (bonus >= 0);
ALTER TABLE salaries ADD COLUMN IF NOT EXISTS deduction bigint NOT NULL DEFAULT 0 CHECK (deduction >= 0);
ALTER TABLE salaries ADD COLUMN IF NOT EXISTS advance bigint NOT NULL DEFAULT 0 CHECK (advance >= 0);
ALTER TABLE salaries ADD COLUMN IF NOT EXISTS paid_on date;

-- 5. Attendance: one row per staff per day.
CREATE TABLE IF NOT EXISTS attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  date date NOT NULL,
  status text NOT NULL CHECK (status IN ('present','leave','absent','weekend')),
  note text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, date)
);
CREATE INDEX IF NOT EXISTS attendance_date_idx ON attendance(date);

-- 6. Notes written next to a staff member's monthly pay.
CREATE TABLE IF NOT EXISTS salary_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  month date NOT NULL CHECK (extract(day from month) = 1),
  author text NOT NULL,
  message text NOT NULL,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS salary_comments_month_idx ON salary_comments(month, user_id);
