-- Additive migration for Pathao Courier: pickup sub-categories, parcels and their history.
-- No existing value is changed or removed.

-- 1. A shop is a main category. Sub-categories belong to one shop; each can have its own Pathao store.
ALTER TABLE shops ADD COLUMN IF NOT EXISTS pathao_store_id bigint CHECK (pathao_store_id > 0);
-- Which Pathao account the shop's parcels go through, as named in the environment (MOTOBEX for PATHAO_MOTOBEX_CLIENT_ID).
ALTER TABLE shops ADD COLUMN IF NOT EXISTS pathao_account text NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS shop_subcategories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE RESTRICT,
  name text NOT NULL,
  pathao_store_id bigint CHECK (pathao_store_id > 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, name)
);

ALTER TABLE transactions ADD COLUMN IF NOT EXISTS subcategory_id uuid REFERENCES shop_subcategories(id) ON DELETE RESTRICT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS weight_grams integer CHECK (weight_grams BETWEEN 500 AND 10000);

-- 2. One parcel per order. `unknown` means Pathao's answer never arrived, so it may or may not be booked.
CREATE TABLE IF NOT EXISTS parcels (
  transaction_id uuid PRIMARY KEY REFERENCES transactions(id) ON DELETE RESTRICT,
  token text NOT NULL UNIQUE,
  state text NOT NULL CHECK (state IN ('booking','booked','failed','unknown')),
  error text NOT NULL DEFAULT '',
  store_id bigint NOT NULL,
  weight_grams integer NOT NULL,
  cod bigint NOT NULL CHECK (cod >= 0),
  consignment_id text UNIQUE,
  delivery_fee bigint CHECK (delivery_fee >= 0),
  status text NOT NULL DEFAULT '',
  rider_name text NOT NULL DEFAULT '',
  rider_phone text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  attempted_at timestamptz NOT NULL DEFAULT now(),
  booked_at timestamptz,
  checked_at timestamptz
);

ALTER TABLE parcels ADD COLUMN IF NOT EXISTS account text NOT NULL DEFAULT '';

-- 3. Every update is its own row; rows are only ever added.
CREATE TABLE IF NOT EXISTS parcel_events (
  id bigserial PRIMARY KEY,
  transaction_id uuid NOT NULL REFERENCES parcels(transaction_id) ON DELETE RESTRICT,
  event text NOT NULL,
  message text NOT NULL DEFAULT '',
  source text NOT NULL CHECK (source IN ('booking','webhook','refresh')),
  happened_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb,
  UNIQUE (transaction_id, event, happened_at)
);
