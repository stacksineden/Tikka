-- Tikka Plus from Monday 21 December 2026 (docs/PLAN_2027.md, decided 18 Dec 2026; the lawyer gave
-- the go-ahead on 19 Dec): ₦25,000 for 30 days or ₦65,000 for 90 days, with the same drops as
-- before (1 a month, 3 a quarter) and the same price for another drop. Push this on 21 December:
-- the price changes the moment it runs.
-- * A payment already started keeps its amount (complete_payment() checks the payment's own
--   amount), and owners on Plus keep the days they paid for; their next purchase is at the new price.
-- * The Christmas sale ends on 21 December 00:00 WAT instead of 4 January: the ₦5,000 month and
--   Tikka Studio's 50% off stop by themselves (private.plus_sale_now() and the enquiry trigger read
--   ends_at). Payments already marked with the sale keep it.

update public.plus_prices set price_kobo = 2500000 where id = 'monthly';
update public.plus_prices set price_kobo = 6500000 where id = 'quarter';

update public.promotions set ends_at = '2026-12-21 00:00+01'
where id = 'christmas_2026' and ends_at > '2026-12-21 00:00+01';
