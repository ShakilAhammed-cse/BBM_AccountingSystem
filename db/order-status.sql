ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS order_status text
  CHECK (order_status IN ('delivered', 'cancelled'));
