-- Until 2027-01-10 uploads are free and unlimited for every shop (owner decision 2026-12-07).
-- The free plan is what every shop without a paid subscription gets, so lifting its limits is enough.
-- Before 2027-01-10 set real limits again (the old values: listings_limit 1, listings_period_days 7, max_photos 2,
-- video_allowed false, max_video_seconds 0) and set plansEnabled = true in apps/mobile/src/lib/plans.ts.
update public.seller_plans
set listings_limit = 10000, listings_period_days = 7, max_photos = 10, video_allowed = true, max_video_seconds = 30
where id = 'free';
