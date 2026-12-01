-- Hosted Supabase grants Auth schema usage to authenticated, but postgres cannot
-- grant it directly to custom roles. The executor retains NOBYPASSRLS.
grant authenticated to glazed_executor;
