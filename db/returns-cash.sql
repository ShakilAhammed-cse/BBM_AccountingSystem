-- Additive migration for the returned-product list and the daily cash book.
-- No existing value is changed or removed.

-- 1. What happened to the goods of a returned order. An order without a row is still on its way back.
CREATE TABLE IF NOT EXISTS order_returns (
  transaction_id uuid PRIMARY KEY REFERENCES transactions(id) ON DELETE RESTRICT,
  condition text NOT NULL CHECK (condition IN ('waiting','good','damaged')),
  received_on date,
  note text NOT NULL DEFAULT '',
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Cash in hand, one row per day. opening NULL: the day starts with what the day before ended with.
CREATE TABLE IF NOT EXISTS cash_days (
  date date PRIMARY KEY,
  opening bigint CHECK (opening >= 0),
  counted bigint CHECK (counted >= 0),
  note text NOT NULL DEFAULT '',
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Cash put in or taken out that is neither a sale nor an expense, so profit does not change.
CREATE TABLE IF NOT EXISTS cash_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  date date NOT NULL,
  direction text NOT NULL CHECK (direction IN ('in','out')),
  amount bigint NOT NULL CHECK (amount > 0),
  title text NOT NULL,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS cash_entries_date_idx ON cash_entries(date) WHERE deleted_at IS NULL;
