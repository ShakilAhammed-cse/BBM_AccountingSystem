
-- Additive migration: confirmed orders typed with the call entry.
-- NULL = not typed, so the orders in the list are counted. No existing value is changed or removed.
ALTER TABLE call_logs ADD COLUMN IF NOT EXISTS confirmed_orders integer CHECK (confirmed_orders >= 0);
