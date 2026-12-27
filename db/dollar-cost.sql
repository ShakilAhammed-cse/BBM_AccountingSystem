
-- Additive migration: daily dollar cost per staff, written with the call entry.
-- US cents. NULL = not written. No existing value is changed or removed.
ALTER TABLE call_logs ADD COLUMN IF NOT EXISTS dollar_cost bigint CHECK (dollar_cost >= 0);
