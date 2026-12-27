-- Additive migration: Pathao's COD fee, and orders placed directly in the Pathao app.
-- No existing value is changed or removed.
ALTER TABLE parcels ADD COLUMN IF NOT EXISTS cod_fee bigint CHECK (cod_fee >= 0);
-- app: booked from here. pathao: the order itself came from the Pathao app. linked: placed in the Pathao app, for an order already typed here.
ALTER TABLE parcels ADD COLUMN IF NOT EXISTS origin text NOT NULL DEFAULT 'app' CHECK (origin IN ('app','pathao','linked'));
