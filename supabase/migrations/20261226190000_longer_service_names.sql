-- Longer service names (29 Nov 2026): "Early or late makeup (before 7am or after 7pm)" is 46
-- characters, over the old 40. Service names go up to 60, the same as a booking's service name,
-- the waitlist's and a sale's item, which copy it (PAGE_LIMITS.serviceName in lib/page.ts).
-- A portfolio collection's Book button keeps a service's name, so it widens too.

alter table public.business_services alter column name type varchar(60);
alter table public.business_collections alter column service_name type varchar(60);
