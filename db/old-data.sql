-- Additive migration: clearing old accounts from the app, with a copy to put them back.
-- No existing value is changed or removed by running this.
CREATE TABLE IF NOT EXISTS data_resets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  upto date NOT NULL,
  counts jsonb NOT NULL,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  restored_by uuid REFERENCES users(id),
  restored_at timestamptz
);
-- What one clearing took away. Tables with deleted_at keep their rows, so only the id is noted; other rows are copied whole.
-- The user columns keep a staff member's account in the database while a copied row still needs it.
CREATE TABLE IF NOT EXISTS data_reset_rows (
  id bigserial PRIMARY KEY,
  reset_id uuid NOT NULL REFERENCES data_resets(id) ON DELETE RESTRICT,
  tbl text NOT NULL,
  data jsonb NOT NULL,
  user_id uuid REFERENCES users(id) ON DELETE RESTRICT,
  by_id uuid REFERENCES users(id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS data_reset_rows_reset_idx ON data_reset_rows(reset_id, tbl);
