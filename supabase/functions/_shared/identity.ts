/** Username accounts use a reserved non-deliverable Auth identifier, never a contact email. */
export const USERNAME_PATTERN = /^[a-z0-9_]{3,30}$/;
export const USERNAME_DOMAIN = 'users.glazed.invalid';
export function normalizeUsername(value: string): string { return value.trim().toLowerCase(); }
export function usernameEmail(value: string): string { return `${normalizeUsername(value)}@${USERNAME_DOMAIN}`; }
export function usernameFromEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const normalized = email.toLowerCase();
  const suffix = `@${USERNAME_DOMAIN}`;
  if (!normalized.endsWith(suffix)) return null;
  const username = normalized.slice(0, -suffix.length);
  return USERNAME_PATTERN.test(username) ? username : null;
}

/** Public email signup must not impersonate an internal username identity. */
export function isSignupEmail(value: string): boolean {
  const email = normalizeUsername(value);
  const [local, domain, extra] = email.split('@');
  return email.length <= 254 && local.length <= 64 && extra === undefined
    && local.split('.').every(part => /^[\p{L}\p{M}\p{N}!#$%&'*+/=?^_`{|}~-]+$/u.test(part))
    && Boolean(domain && domain !== USERNAME_DOMAIN && domain.includes('.')
      && domain.split('.').every(label => /^[\p{L}\p{N}](?:[\p{L}\p{M}\p{N}-]{0,61}[\p{L}\p{M}\p{N}])?$/u.test(label)));
}
