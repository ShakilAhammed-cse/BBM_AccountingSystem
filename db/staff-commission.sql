-- Additive migration: selling staff, 4-step order status, delivery commission,
-- readable order numbers and the daily call log.
-- No existing value is changed or removed. Existing orders keep order_status
-- NULL (shown as "Confirmed") and staff_id NULL (shown as "not assigned").

-- 1. Order status: Confirmed (default) / Delivered / Returned / Cancelled.
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_order_status_check;
ALTER TABLE transactions ADD CONSTRAINT transactions_order_status_check
  CHECK (order_status IN ('pending','confirmed','shipped','delivered','returned','cancelled'));
ALTER TABLE transactions ALTER COLUMN order_status SET DEFAULT 'confirmed';
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS status_updated_at timestamptz;

-- 2. Selling staff and the commission fixed at the moment of delivery (paisa).
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS staff_id uuid REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS commission bigint CHECK (commission >= 0);
CREATE INDEX IF NOT EXISTS transactions_staff_date_idx ON transactions(staff_id, date DESC) WHERE deleted_at IS NULL;

-- 3. Readable Order ID. Only the new, empty column is filled, oldest order first.
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS order_no bigint;
CREATE SEQUENCE IF NOT EXISTS transactions_order_no_seq OWNED BY transactions.order_no;
WITH base AS (SELECT COALESCE(max(order_no), 0) AS n FROM transactions),
numbered AS (
  SELECT id, (SELECT n FROM base) + row_number() OVER (ORDER BY created_at, id) AS n
  FROM transactions WHERE order_no IS NULL
)
UPDATE transactions t SET order_no = numbered.n FROM numbered WHERE t.id = numbered.id;
SELECT setval('transactions_order_no_seq',
  GREATEST((SELECT COALESCE(max(order_no), 0) FROM transactions), 1),
  (SELECT count(*) > 0 FROM transactions));
ALTER TABLE transactions ALTER COLUMN order_no SET DEFAULT nextval('transactions_order_no_seq');
CREATE UNIQUE INDEX IF NOT EXISTS transactions_order_no_idx ON transactions(order_no);

-- 4. Per-staff commission rate. fixed = paisa per delivery, percent = hundredths of a percent.
ALTER TABLE users ADD COLUMN IF NOT EXISTS commission_type text NOT NULL DEFAULT 'fixed'
  CHECK (commission_type IN ('fixed','percent'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS commission_rate bigint NOT NULL DEFAULT 0
  CHECK (commission_rate >= 0);

-- 5. Daily received-call count per staff.
CREATE TABLE IF NOT EXISTS call_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  date date NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  calls integer NOT NULL CHECK (calls >= 0),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (date, user_id)
);
CREATE INDEX IF NOT EXISTS call_logs_user_date_idx ON call_logs(user_id, date DESC);
