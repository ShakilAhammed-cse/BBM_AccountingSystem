# Bangla Business Management & Accounting System

Next.js + PostgreSQL business management system based on the supplied SRS.

## Local setup
1. Copy `.env.example` to `.env.local` and set `DATABASE_URL`.
2. `npm install`
3. `npm run db:migrate`
4. Create the first owner with `OWNER_EMAIL`, `OWNER_NAME`, `OWNER_PASSWORD` environment variables and run `npm run db:owner`.
5. `npm run dev`

## Multi-shop migration
Run `npm run db:migrate` against the existing database after deploying these
changes. The migration is additive: it creates `shops` and `shop_staff`, and
adds nullable `shop_id` columns to `transactions` and `expenses`. Existing
transactions are intentionally left unassigned so the Owner can review and
assign them manually; no historical shop is inferred.

Owners and Admins with the staff-management permission can manage shops and
assign up to two active Admin/Staff users per shop. New transactions require a
shop, and Staff can only choose shops to which they are assigned.

## Vercel
Import the GitHub repository in Vercel and add `DATABASE_URL` as an Environment Variable. R2 variables are optional until file uploads are introduced. Run the schema migration once against the production Neon database before first use.

Never commit `.env.local` or credentials.

## Staff, order status and commission migration
`npm run db:migrate` also applies `db/staff-commission.sql`. It is additive and
safe to run more than once:
- Order status becomes Confirmed / Delivered / Returned / Cancelled. Existing
  orders keep an empty status and are shown and counted as Confirmed.
- New `staff_id` (selling staff) and `commission` columns on transactions.
  Existing orders stay "staff not assigned" until someone edits them.
- New readable `order_no` (Order ID): existing orders are numbered oldest first,
  new orders continue the sequence. No other value is changed.
- Per-staff commission rate on users (fixed taka per delivery or % of sale).
- New `call_logs` table for daily received calls.

Commission is earned only on Delivered orders. The amount is fixed at the moment
an order becomes Delivered using the staff's rate at that time; moving it to
Returned/Cancelled removes it. Run the migration before deploying this code.
