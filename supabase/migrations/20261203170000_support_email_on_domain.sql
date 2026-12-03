-- The in-app "Contact support" address is app_settings.report_settings.support_email. It was
-- seeded with a personal mailbox before reproyale.app existed. The public site, the privacy
-- policy and src/config/site.json all use help@reproyale.app now, so the app should too.
--
-- Only a value still on the old personal mailbox's domain is replaced. Anything else (a
-- different address someone set by hand, or an address already on reproyale.app) is left
-- alone, and running this twice changes nothing.
update public.app_settings
set value = jsonb_set(value, '{support_email}', '"help@reproyale.app"'::jsonb),
    updated_at = now()
where key = 'report_settings'
  and lower(value ->> 'support_email') like '%@yahoo.com';
