-- Additive migration for the new order book: other cost, COD, fixed commission,
-- consignment number of other couriers, and monthly staff targets.
-- No existing value is changed or removed.

-- 1. `extra` stays the full extra cost, so it includes courier_fee and other_cost and profit keeps its meaning.
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS other_cost bigint NOT NULL DEFAULT 0 CHECK (other_cost >= 0);
-- NULL: worked out as sale minus advance.
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS cod_amount bigint CHECK (cod_amount >= 0);
-- NULL: the staff member's rate at delivery.
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS commission_manual bigint CHECK (commission_manual >= 0);
-- Typed by hand for couriers other than Pathao. Pathao's number is in parcels.
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS consignment_no text NOT NULL DEFAULT '';

-- 2. Monthly targets per staff member.
CREATE TABLE IF NOT EXISTS staff_targets (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  month date NOT NULL CHECK (extract(day from month) = 1),
  calls integer NOT NULL DEFAULT 0 CHECK (calls >= 0),
  orders integer NOT NULL DEFAULT 0 CHECK (orders >= 0),
  deliveries integer NOT NULL DEFAULT 0 CHECK (deliveries >= 0),
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, month)
);
