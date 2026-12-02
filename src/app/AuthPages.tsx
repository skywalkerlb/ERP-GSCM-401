import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert } from '@/components/Alert';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Logo } from '@/components/Logo';
import { Skeleton } from '@/components/Skeleton';
import { TextField } from '@/components/TextField';
import { Select } from '@/components/Select';
import { useAuth, friendlyAuthError, signupFieldErrors, type AppRole, type Profile } from '@/hooks/useAuth';
import { homeFor } from '@/hooks/useRole';
import { isDemoConfigured, enterDemo, isDemo, supabase } from '@/lib/supabase';
import { ThemeToggle } from './ThemeToggle';
import { appUrl } from '@/lib/appUrl';
import { selectedBusiness, shopPath } from '@/lib/businessContext';

const DEMO_ROLES = [
  { value: 'owner', label: 'Owner' }, { value: 'admin', label: 'Admin' },
  { value: 'manager', label: 'Manager' }, { value: 'cashier', label: 'Cashier' },
  { value: 'baker', label: 'Baker' }, { value: 'customer', label: 'Customer' },
];

function DemoSelector() {
  const [expanded, setExpanded] = useState(false);
  const [role, setRole] = useState<AppRole>('manager');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function openDemo() {
    setBusy(true); setError('');
    try { await enterDemo(role); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'The demo could not open. Try again.'); }
    finally { setBusy(false); }
  }
  if (!expanded) return <p className="auth-foot"><Button variant="ghost" onClick={() => setExpanded(true)} aria-expanded={false}>Try the demo</Button></p>;
  return <section className="auth-form" aria-label="Try the demo">
    <div className="auth-divider text-label">Try the demo</div>
    {error && <Alert tone="danger" title="Could not open demo">{error}</Alert>}
    <Select label="Demo role" options={DEMO_ROLES} value={role} onChange={(event) => setRole(event.target.value as AppRole)} disabled={busy} />
    <Button variant="secondary" onClick={() => void openDemo()} disabled={busy || !isDemoConfigured}>{busy ? 'Opening demo' : error ? 'Try demo again' : 'Enter demo'}</Button>
    {!isDemoConfigured && <p className="gz-muted text-body-sm">The demo is unavailable because setup is incomplete. Ask the platform owner to finish demo setup.</p>}
  </section>;
}

function hasAuthLinkError(): boolean {
    const query = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.slice(1));
    return query.has('error') || query.has('error_code') || hash.has('error') || hash.has('error_code');
}

export function AuthFrame({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const [linkError] = useState(hasAuthLinkError);
  return (
    <div className="auth-page">
      <div className="auth-page__theme">
        <ThemeToggle />
      </div>
      <div className="auth-card">
        <div className="auth-brand">
          <Logo />
          <h1 className="text-h1" style={{ margin: 0 }}>
            {title}
          </h1>
          {subtitle && <p className="gz-muted" style={{ margin: 0 }}>{subtitle}</p>}
        </div>
        <Card>{linkError && <Alert tone="warning" title="This email link could not be used">The link may have expired or already been used. Sign in with your username and password, or request a new password reset link for an existing email account.</Alert>}{children}</Card>
      </div>
    </div>
  );
}

/** Where to go after signing in: staff to their home screen (or where they were headed), customers to /shop. */
function destination(profile: Profile, from: string | undefined): string {
  if (profile.role === 'customer') return from?.includes('/shop') ? from : shopPath();
  return from && !from.includes('/shop') && from !== '/login' ? from : homeFor(profile.role);
}

function useRedirectIfSignedIn(): ReactNode {
  const [linkError] = useState(hasAuthLinkError);
  const { session, profile, loading } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  if (loading) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <Skeleton variant="block" />
        </div>
      </div>
    );
  }
  if (session && profile && !linkError) return <Navigate to={destination(profile, from)} replace />;
  return null;
}

function SignInForm() {
  const { signIn, profileError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(nextEmail: string, nextPassword: string) {
    setBusy(true);
    setError('');
    try {
      const result = await signIn(nextEmail, nextPassword);
      if (result.error) setError(result.error);
      else if (result.profile === null) setError('You are signed in, but your account has no role yet. Ask the platform owner to set it up.');
      else if (result.profile) navigate(destination(result.profile, (location.state as { from?: string } | null)?.from), { replace: true });
    } catch (cause) { setError(friendlyAuthError(cause)); }
    finally { setBusy(false); }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void submit(email, password);
  }

  return (
    <>
      <form className="auth-form" onSubmit={onSubmit} noValidate>
        {(error || profileError) && <Alert tone="danger" title="Could not sign in">{error || profileError}</Alert>}
        <TextField label="Username or email" autoComplete="username" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} required />
        <TextField label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <Button type="submit" variant="primary" size="lg" disabled={busy || !email || !password}>
          {busy ? 'Signing in' : 'Sign in'}
        </Button>
      </form>
      <p className="auth-foot text-body-sm"><Link className="gz-link" to="/forgot-password">Reset your password</Link></p>
    </>
  );
}

/** Staff sign in at /login. Customers who sign in here are sent to /shop. */
export function LoginPage() {
  const redirect = useRedirectIfSignedIn();
  if (redirect) return <>{redirect}</>;
  return (
    <AuthFrame title="Sign in to Glazed">
      <SignInForm />
      <p className="auth-foot text-body-sm"><Link className="gz-link" to="/create-business">Create a business</Link>{' · '}<Link className="gz-link" to={shopPath('/signup')}>Customer signup</Link></p>
      <DemoSelector />
    </AuthFrame>
  );
}

/** Customer sign in at /shop/login. */
export function PortalLoginPage() {
  const redirect = useRedirectIfSignedIn();
  if (redirect) return <>{redirect}</>;
  return (
    <AuthFrame title="Order fresh donuts" >
      <SignInForm />
      <p className="auth-foot text-body-sm">
        New here?{' '}
        <Link className="gz-link" to={shopPath('/signup')}>
          Create an account
        </Link>
        {' '}or{' '}
        <Link className="gz-link" to="/login">
          sign in as staff
        </Link>
      </p>
      <DemoSelector />
    </AuthFrame>
  );
}

/** Customer signup signs in and opens the selected shop once access loads. */
export function PortalSignupPage() {
  const { session, signUp, refreshProfile } = useAuth();
  const redirect = useRedirectIfSignedIn();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<ReturnType<typeof signupFieldErrors>>({});
  if (redirect) return <>{redirect}</>;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const invalid = signupFieldErrors({ username, password });
    setFieldErrors(invalid);
    if (Object.keys(invalid).length) return;
    setBusy(true);
    try {
      const result = await signUp({ username, password });
      if (result.fieldErrors) setFieldErrors(result.fieldErrors);
      else if (result.error) setError(result.error);
      else setPassword('');
    } catch (cause) { setError(friendlyAuthError(cause)); }
    finally { setBusy(false); }
  }

  async function retryShopAccess() {
    setBusy(true);
    setError('');
    try {
      if (!await refreshProfile()) setError('Shop access is still unavailable. Try again or contact the shop.');
    } finally { setBusy(false); }
  }

  if (session) return (
    <AuthFrame title="Open the shop">
      <div className="auth-form">
        <Alert tone="danger" title="Could not load shop access">{error || 'You are signed in. Try loading the shop again.'}</Alert>
        <Button variant="primary" size="lg" disabled={busy} onClick={() => void retryShopAccess()}>
          {busy ? 'Loading shop' : 'Retry shop access'}
        </Button>
      </div>
    </AuthFrame>
  );

  return (
    <AuthFrame title="Create your account" subtitle="Use your email or choose a username, then set a password.">
      <form className="auth-form" onSubmit={onSubmit} noValidate>
        {error && <Alert tone="danger" title="Could not create the account">{error}</Alert>}
        <TextField label="Username or email" autoComplete="username" autoCapitalize="none" spellCheck={false} error={fieldErrors.username} hint="Enter an email or use 3–30 letters, numbers or underscores. Uppercase and lowercase count as the same account." value={username} onChange={(e) => setUsername(e.target.value)} required />
        <TextField label="Password" type="password" autoComplete="new-password" error={fieldErrors.password} hint="At least 6 characters." value={password} onChange={(e) => setPassword(e.target.value)} required />
        <Button type="submit" variant="primary" size="lg" disabled={busy || !username.trim() || !password || isDemo}>
          {busy ? 'Creating account' : 'Create account'}
        </Button>
      </form>
      <p className="auth-foot text-body-sm">Your account starts with customer access. An administrator or manager can grant staff access.</p>
      <p className="auth-foot text-body-sm">Already have an account? <Link className="gz-link" to={shopPath('/login')}>Sign in</Link></p>
    </AuthFrame>
  );
}


export function PasswordRecoveryPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const { error: failure } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: appUrl('/update-password') + (selectedBusiness()?.slug ? `?business=${encodeURIComponent(selectedBusiness()!.slug)}` : '') });
      if (failure) throw failure;
      setSent(true);
    } catch (cause) { setError(friendlyAuthError(cause)); }
    finally { setBusy(false); }
  }
  return <AuthFrame title="Reset your password" subtitle="For a username account, ask your manager or administrator to reset your password.">
    <p className="gz-muted text-body-sm">Already have an email account? Enter its email below to receive a reset link.</p>
    {sent ? <Alert tone="info" title="Check your email">If an account exists for that email, a reset link has been sent.</Alert> :
      <form className="auth-form" onSubmit={submit}>
        {error && <Alert tone="danger" title="Could not send the link">{error}</Alert>}
        <TextField label="Email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
        <Button variant="primary" type="submit" disabled={busy || isDemo}>{busy ? 'Sending link' : 'Send reset link'}</Button>
      </form>}
    <p className="auth-foot"><Link className="gz-link" to="/login">Back to sign in</Link></p>
  </AuthFrame>;
}

/** Handles password recovery and invited staff choosing their first password. */
export function PasswordUpdatePage() {
  const [linkError] = useState(hasAuthLinkError);
  const { session, loading, signOut } = useAuth();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('');
    if (password.length < 6) { setError('Use a password with at least 6 characters.'); return; }
    if (password !== confirmation) { setError('The passwords do not match. Enter the same password in both fields.'); return; }
    setBusy(true);
    try {
      const { error: failure } = await supabase.auth.updateUser({ password });
      if (failure) throw failure;
      await signOut();
      setSaved(true);
    } catch (cause) { setError(friendlyAuthError(cause)); }
    finally { setBusy(false); }
  }
  return <AuthFrame title="Choose your password" subtitle="Set a password to access your account.">
    {session?.user?.email && !saved && <p className="gz-muted text-body-sm">Your username is <strong>{session.user.email}</strong>. Use this email and your new password to sign in.</p>}
    {loading ? <Skeleton variant="block" /> : saved ? <Alert tone="success" title="Password saved">Sign in with your new password to continue.</Alert> : !session || linkError ?
      <Alert tone="warning" title="Open your email link">Use the latest invitation or password reset link. If it has expired, request another link.</Alert> :
      <form className="auth-form" onSubmit={submit}>
        {error && <Alert tone="danger" title="Could not save password">{error}</Alert>}
        <TextField label="New password" type="password" autoComplete="new-password" minLength={6} required value={password} onChange={(event) => setPassword(event.target.value)} />
        <TextField label="Confirm password" type="password" autoComplete="new-password" minLength={6} required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
        <Button variant="primary" type="submit" disabled={busy || isDemo}>{busy ? 'Saving password' : 'Save password'}</Button>
      </form>}
    <p className="auth-foot"><Link className="gz-link" to="/login">Back to sign in</Link> · <Link className="gz-link" to="/forgot-password">Request a new reset link</Link></p>
  </AuthFrame>;
}
