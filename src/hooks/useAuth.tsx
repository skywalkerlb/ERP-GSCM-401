import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase, isDemo, exitDemo } from '@/lib/supabase';
import { selectedBusiness, selectBusiness } from '@/lib/businessContext';
import { queryClient } from '@/lib/queryClient';
import { USERNAME_PATTERN, normalizeUsername, usernameEmail, isSignupEmail } from '../../supabase/functions/_shared/identity';

export type AppRole = 'owner' | 'admin' | 'manager' | 'cashier' | 'baker' | 'customer';
type Membership = { business_id: string; name: string; slug: string; role: AppRole };
export interface Profile {
  memberships?: Membership[];
  user_id: string;
  business_id?: string;
  full_name: string | null;
  role: AppRole;
  home_location_id: number | null;
  customer_id: number | null;
}
export interface AuthResult { error?: string }
type SignupFields = { username: string; password: string };
type SignupFieldErrors = Partial<Record<keyof SignupFields, string>>;
const invalidSignupEmail = 'Enter a valid email address or choose a username.';

export function signupFieldErrors(input: SignupFields): SignupFieldErrors {
  return {
    ...(!USERNAME_PATTERN.test(normalizeUsername(input.username)) && !isSignupEmail(input.username) ? { username: 'Enter a valid email or use 3–30 letters, numbers or underscores.' } : {}),
    ...(input.password.length < 6 ? { password: 'Use a password with at least 6 characters.' } : {}),
  };
}
export interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  profileError: string | null;
  loading: boolean;
  signIn: (identifier: string, password: string) => Promise<AuthResult & { profile?: Profile | null }>;
  signUp: (input: SignupFields) => Promise<AuthResult & { fieldErrors?: SignupFieldErrors }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<Profile | null>;
}
const AuthContext = createContext<AuthContextValue | null>(null);

function isInvalidEmailFormat(code: string | undefined, message: string): boolean {
  return (!code || code === 'validation_failed') && message.toLowerCase().includes('validate email address');
}

/** Return actionable errors without treating backend failures as an unassigned role. */
export function friendlyAuthError(error: unknown): string {
  const value = error as { code?: string; message?: string; status?: number } | null;
  const message = value?.message ?? '';
  switch (value?.code) {
    case 'invalid_credentials': return 'That username or email and password do not match. Check both or reset your password.';
    case 'email_not_confirmed': return 'Account setup is incomplete. Ask the platform owner to finish account setup, then try signing in again.';
    case 'user_already_exists': case 'email_exists': return 'That account already exists. Sign in instead or choose another username or email.';
    case 'over_request_rate_limit': case 'over_email_send_rate_limit': return 'Too many attempts. Wait a minute and try again.';
    case 'weak_password': return 'Choose a longer, stronger password with a mix of letters, numbers and symbols.';
    case 'email_address_invalid': return 'Use a different email address.';
    case 'signup_disabled': case 'email_provider_disabled':
      return 'Account creation is unavailable. Ask the platform owner to check signup settings.';
    case 'PGRST205': case '42P01': return 'Account setup is unavailable. Ask the platform owner to finish backend setup, then try again.';
    case '42501': return 'Your account profile could not be loaded. Ask the platform owner to check your access.';
  }
  if (isInvalidEmailFormat(value?.code, message)) return 'Enter a valid email address.';
  const m = message.toLowerCase();
  if (m.includes('invalid login')) return 'That username or email and password do not match. Check both or reset your password.';
  if (m.includes('email not confirmed')) return 'Account setup is incomplete. Ask the platform owner to finish account setup, then try signing in again.';
  if (m.includes('already registered')) return 'That account already exists. Sign in instead or choose another username or email.';
  if (value?.status === 429 || m.includes('rate limit')) return 'Too many attempts. Wait a minute and try again.';
  if (value?.status === 0 || m.includes('fetch') || m.includes('network')) return 'Could not reach the server. Check your connection and try again.';
  return 'The request could not be completed. Try again, or ask the platform owner for help.';
}

let businessReloadPending = false;

async function fetchProfile(userId: string): Promise<Profile | null> {
  const memberships = await supabase.rpc('list_business_memberships');
  if (memberships.error) throw memberships.error;
  let rows = (memberships.data ?? []) as Membership[];
  let membership = rows?.find(row => row.business_id === selectedBusiness()?.business_id);
  const isShop = window.location.pathname.includes('/shop');
  if (!membership && !isShop && rows?.length) {
    const previous = selectedBusiness();
    membership = rows[0];
    selectBusiness(membership);
    if (previous && previous.business_id !== membership.business_id) {
      // Revocation or another identity can invalidate a persisted selection.
      // Discard local forms and pending work just as the explicit switcher does.
      queryClient.clear();
      businessReloadPending = true;
      window.location.reload();
      return null;
    }
  }
  if (isShop && !membership) {
    const joined = await supabase.rpc('ensure_business_customer');
    if (joined.error) throw joined.error;
    const refreshed = await supabase.rpc('list_business_memberships');
    if (refreshed.error) throw refreshed.error;
    rows = refreshed.data ?? [];
  }
  const { data, error } = await supabase.from('profiles')
    .select('business_id, user_id, full_name, role, home_location_id, customer_id').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data ? { ...data, memberships: rows } as Profile : null;
}
async function fetchProfileWithRetry(userId: string): Promise<Profile | null> {
  if (businessReloadPending) return null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const profile = await fetchProfile(userId);
    if (profile || businessReloadPending) return profile;
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [sessionChecked, setSessionChecked] = useState(!isSupabaseConfigured);
  const [checkedUserId, setCheckedUserId] = useState<string | null>(null);
  const userId = session?.user.id ?? null;
  const currentProfile = useRef<Profile | null>(null);
  const currentUserId = useRef(userId);
  currentUserId.current = userId;
  const applyProfile = useCallback((next: Profile | null) => {
    const previous = currentProfile.current;
    if (previous?.business_id !== next?.business_id || previous?.user_id !== next?.user_id || previous?.role !== next?.role || previous?.home_location_id !== next?.home_location_id || previous?.customer_id !== next?.customer_id) queryClient.clear();
    currentProfile.current = next;
    setProfile(next);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    let eventReceived = false;
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      eventReceived = true;
      if (active) { setSession(next); setSessionChecked(true); }
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active || eventReceived) return;
      setSession(data.session);
      if (error) setProfileError(friendlyAuthError(error));
    }).catch((error: unknown) => {
      if (active) setProfileError(friendlyAuthError(error));
    }).finally(() => { if (active) setSessionChecked(true); });
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    let active = true;
    applyProfile(null);
    setProfileError(null);
    if (!userId) { setCheckedUserId(null); return; }
    let inFlight = false;
    let accessChanged = false;
    const refresh = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const next = await fetchProfileWithRetry(userId);
        if (!active) return;
        applyProfile(next);
        setProfileError(null);
        if (!next) setProfileError('You are signed in, but your account has no role yet. Ask the platform owner to set it up.');
      } catch (error) {
        if (active) { applyProfile(null); setProfileError(friendlyAuthError(error)); }
      } finally {
        inFlight = false;
        if (active) setCheckedUserId(userId);
        if (active && accessChanged) {
          accessChanged = false;
          void refresh();
        }
      }
    };
    void refresh();
    const onFocus = () => { void refresh(); };
    const interval = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 30_000);
    window.addEventListener('focus', onFocus);
    // Treat realtime payloads only as invalidation signals; read access through RLS again.
    const channel = supabase.channel(`account:${userId}:access`, { config: { private: true } })
      .on('broadcast', { event: 'access-change' }, () => {
        if (inFlight) accessChanged = true;
        else void refresh();
      })
      .subscribe();
    return () => { active = false; window.clearInterval(interval); window.removeEventListener('focus', onFocus); void supabase.removeChannel(channel); };
  }, [userId, applyProfile]);

  const signIn = useCallback<AuthContextValue['signIn']>(async (identifier, password) => {
    const value = normalizeUsername(identifier);
    if (!value || !password) return { error: 'Enter your username and password.' };
    if (!value.includes('@') && !USERNAME_PATTERN.test(normalizeUsername(value))) return { error: 'Enter your username or email.' };
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: value.includes('@') ? value : usernameEmail(value), password });
      if (error) return { error: friendlyAuthError(error) };
      const next = data.user ? await fetchProfileWithRetry(data.user.id) : null;
      setSession(data.session);
      applyProfile(next);
      setCheckedUserId(data.user?.id ?? null);
      setProfileError(next ? null : 'You are signed in, but your account has no role yet. Ask the platform owner to set it up.');
      return { profile: next };
    } catch (error) { return { error: friendlyAuthError(error) }; }
  }, [applyProfile]);
  const signUp = useCallback<AuthContextValue['signUp']>(async ({ username, password }) => {
    const invalid = signupFieldErrors({ username, password });
    if (Object.keys(invalid).length) return { fieldErrors: invalid };
    if (isDemo) return { error: 'Exit the demo before creating your account.' };
    try {
      const normalized = normalizeUsername(username);
      const emailSignup = isSignupEmail(normalized);
      const shop = selectedBusiness();
      const { data, error } = await supabase.auth.signUp({
        email: emailSignup ? normalized : usernameEmail(normalized), password,
        options: { data: {
          ...(!emailSignup ? { username: normalized } : {}),
          full_name: normalized,
          ...(shop?.slug && shop.slug !== 'glazed' ? { registration_intent: 'business' } : {}),
        } },
      });
      if (error) {
        if (emailSignup && (error.code === 'email_address_invalid'
          || isInvalidEmailFormat(error.code, error.message))) {
          return { fieldErrors: { username: invalidSignupEmail } };
        }
        const message = friendlyAuthError(error);
        if (error.code === 'weak_password') return { fieldErrors: { password: message } };
        return { error: message };
      }
      if (!data.session || !data.user) return { error: 'Account setup is incomplete. Ask the platform owner to finish account setup, then try signing in again.' };
      // Session hydration owns the profile lookup and keeps the new session available for retry.
      setSession(data.session);
      return {};
    } catch (error) { return { error: friendlyAuthError(error) }; }
  }, []);
  const signOut = useCallback(async () => {
    if (isDemo) { await exitDemo(); return; }
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    queryClient.clear();
    setSession(null); setProfile(null); currentProfile.current = null; setProfileError(null);
  }, []);
  const refreshProfile = useCallback(async () => {
    if (!userId) return null;
    try {
      const next = await fetchProfile(userId);
      if (currentUserId.current !== userId) return null;
      applyProfile(next); setProfileError(next ? null : 'Your account profile is missing. Ask an administrator to finish account setup.'); return next;
    } catch (error) { if (currentUserId.current === userId) { applyProfile(null); setProfileError(friendlyAuthError(error)); } return null; }
  }, [userId, applyProfile]);
  const value = useMemo<AuthContextValue>(() => ({ session, user: session?.user ?? null, profile,
    profileError, loading: !sessionChecked || Boolean(userId && checkedUserId !== userId),
    signIn, signUp, signOut, refreshProfile,
  }), [session, profile, profileError, sessionChecked, userId, checkedUserId, signIn, signUp, signOut, refreshProfile]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>.');
  return ctx;
}
