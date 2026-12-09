-- Target locations (docs/plans/target-locations/00-plan.md), step 2 of 2.
-- APPLY AFTER THE DEPLOY: the code that was live before still calls these two functions.
--
--   ensure_home_market     made a client's home search location from its address (setup code)
--   seed_aiv_from_setup    guessed the AI visibility countries from the Backlinks places or the
--                          client's country
--
-- After this, no database function picks a search or target location from the client's address.

drop function if exists public.ensure_home_market(uuid, integer);
drop function if exists public.seed_aiv_from_setup(uuid);
