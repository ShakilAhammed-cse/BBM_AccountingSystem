-- Additive migration for memo photos and their links to order costs and expense entries.
-- No existing value is changed or removed.
CREATE TABLE IF NOT EXISTS memos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('purchase','extra','other','expense','general')),
  date date NOT NULL,
  note text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS memos_date_idx ON memos(date DESC) WHERE deleted_at IS NULL;

-- The pictures are apart, so lists never load them.
CREATE TABLE IF NOT EXISTS memo_photos (
  memo_id uuid PRIMARY KEY REFERENCES memos(id) ON DELETE RESTRICT,
  photo bytea NOT NULL,
  thumb bytea NOT NULL
);

-- One memo can cover several orders, or several entries of the expense book.
CREATE TABLE IF NOT EXISTS memo_links (
  id bigserial PRIMARY KEY,
  memo_id uuid NOT NULL REFERENCES memos(id) ON DELETE RESTRICT,
  transaction_id uuid REFERENCES transactions(id) ON DELETE RESTRICT,
  expense_id uuid REFERENCES expenses(id) ON DELETE RESTRICT,
  CHECK (num_nonnulls(transaction_id, expense_id) = 1),
  UNIQUE (memo_id, transaction_id),
  UNIQUE (memo_id, expense_id)
);
CREATE INDEX IF NOT EXISTS memo_links_order_idx ON memo_links(transaction_id) WHERE transaction_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS memo_links_expense_idx ON memo_links(expense_id) WHERE expense_id IS NOT NULL;
