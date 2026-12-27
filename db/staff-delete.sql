
-- Additive migration: a staff member removed from the list but kept for old accounts.
-- NULL = not removed. No existing value is changed or removed.
ALTER TABLE users ADD COLUMN IF NOT EXISTS removed_at timestamptz;
