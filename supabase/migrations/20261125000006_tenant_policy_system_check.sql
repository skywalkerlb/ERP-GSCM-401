-- The restrictive tenant policy evaluates this boolean helper for signed-in
-- users. It exposes no data and returns false for authenticated sessions.
grant execute on function public._is_system() to authenticated;
