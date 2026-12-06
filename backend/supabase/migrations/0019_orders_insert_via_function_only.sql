-- Orders now come in exclusively through the `submit-order` Edge Function,
-- which validates every field, forces status 'pending', runs the spam check
-- and inserts with the service role. The open "anyone can insert any column"
-- policy from 0002 is no longer needed and is what allowed fake orders (even
-- ones marked 'archived' with a price, which count as income).
--
-- Apply this ONLY after the frontend that calls `submit-order` is live —
-- otherwise the order form of the still-deployed old site stops working.

drop policy if exists "public can submit orders" on orders;
