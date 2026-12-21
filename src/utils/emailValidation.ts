// Email validation shared across the auth flows.
//
// Three concerns:
//   1. Format  a light, practical email shape check (the HTML5 `type=email`
//      constraint is not enforced consistently across submit paths).
//   2. Test and reserved domains  example.com, test.com, *.test and the like
//      can never receive the sign-up code, so registration refuses them. Only
//      the local dev server lets the team sign up with them, as the backend
//      does in development (EmailValidation.AllowTestDomainSignUp).
//   3. Disposable / throwaway providers  blocked at *registration* only, so
//      accounts map to reachable inboxes. Login / forgot-password intentionally
//      skip the block so anyone who registered before the rule keeps access.
//
// This mirrors the authoritative backend check in appsettings.json >
// EmailValidation, which also asks DNS whether the domain takes mail at all.

export interface EmailValidationResult {
  valid: boolean;
  error?: string;
}

// The team's test domains: real logins on a dev server, never in production.
export const ALLOWED_TEST_DOMAINS = ['test.com', 'dev.com'];

// Names set aside so they never reach a real mailbox (RFC 2606, 6761, 8375):
// placeholder addresses like you@example.com end up here.
export const RESERVED_DOMAINS = ['example.com', 'example.net', 'example.org', 'home.arpa'];

// Top-level names that are reserved or private, so never on the public internet.
export const RESERVED_TOP_LEVELS = ['test', 'example', 'invalid', 'localhost', 'local', 'internal'];

export const NO_MAIL_ERROR =
  "That email address can't receive mail. Please use one you can open: we'll send a code to it.";

// Curated list of the most common disposable / temp-mail providers. Kept in
// sync with backend appsettings.json > EmailValidation.BlockedDomains.
export const BLOCKED_EMAIL_DOMAINS = [
  'yopmail.com', 'yopmail.net', 'yopmail.fr',
  'mailinator.com', 'mailinator.net',
  'tempmail.com', 'temp-mail.org', 'temp-mail.io', 'tempmailo.com', 'tempmail.net',
  'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org', 'guerrillamail.biz',
  'sharklasers.com', 'grr.la', 'guerrillamailblock.com',
  '10minutemail.com', '10minutemail.net', '10minutemail.org',
  'minuteinbox.com', 'tempinbox.com', 'throwawaymail.com', 'throwawaymail.net',
  'trashmail.com', 'trashmail.de', 'trashmail.net',
  'getnada.com', 'nada.email',
  'mailnesia.com', 'maildrop.cc', 'dispostable.com', 'fakeinbox.com',
  'mailcatch.com', 'mohmal.com', 'mytemp.email', 'tmpmail.org', 'tmpmail.net',
  'moakt.com', 'emailondeck.com', 'mailtemp.net', 'spam4.me', 'spambox.us',
  'discard.email', 'discardmail.com', 'discardmail.de',
  'maileater.com', 'tempr.email', 'luxusmail.org', 'inboxbear.com',
  'byom.de', '33mail.com', 'anonbox.net', 'mailde.de', 'wegwerfmail.de',
  'einrot.com', 'spamgourmet.com', 'jetable.org', 'mailexpire.com',
  'deadaddress.com', 'incognitomail.org', 'gishpuppy.com', 'spambog.com',
  'tempemail.co', 'one-time.email', 'fake-mail.net', 'fakemailgenerator.com',
  'mailsac.com', 'inboxkitten.com', 'burnermail.io', 'emailfake.com',
];

// Practical shape: something@something.tld with no whitespace.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Extracts the lowercase domain part of an email, or '' if not parseable. */
function getDomain(email: string): string {
  return email.trim().toLowerCase().split('@')[1] ?? '';
}

/** The domain itself or any subdomain of it, so "mail.yopmail.com" counts as "yopmail.com". */
function domainMatches(domain: string, listed: string): boolean {
  return domain === listed || domain.endsWith(`.${listed}`);
}

/** Format-only check. Used by every auth form. */
export function validateEmailFormat(email: string): EmailValidationResult {
  const trimmed = email.trim();
  if (!trimmed) return { valid: false, error: 'Please enter your email address.' };
  if (!EMAIL_RE.test(trimmed)) return { valid: false, error: 'Please enter a valid email address.' };
  return { valid: true };
}

/** True for the team's test domains and the reserved names that never take mail. */
export function isTestOrReservedEmail(email: string): boolean {
  const domain = getDomain(email);
  if (!domain) return false;
  return !domain.includes('.')
    || RESERVED_TOP_LEVELS.some((tld) => domain.endsWith(`.${tld}`))
    || RESERVED_DOMAINS.some((d) => domainMatches(domain, d))
    || ALLOWED_TEST_DOMAINS.some((d) => domainMatches(domain, d));
}

/** True when the email uses a known disposable provider or one of its subdomains. */
export function isDisposableEmail(email: string): boolean {
  const domain = getDomain(email);
  if (!domain) return false;
  return BLOCKED_EMAIL_DOMAINS.some((d) => domainMatches(domain, d));
}

export interface SignupEmailOptions {
  /** Let test and reserved domains through: the local dev server only. */
  allowTestDomains?: boolean;
}

/** Registration check: format, test/reserved domains, then disposable providers. */
export function validateSignupEmail(
  email: string,
  { allowTestDomains = import.meta.env.DEV }: SignupEmailOptions = {},
): EmailValidationResult {
  const format = validateEmailFormat(email);
  if (!format.valid) return format;
  if (isTestOrReservedEmail(email)) {
    return allowTestDomains ? { valid: true } : { valid: false, error: NO_MAIL_ERROR };
  }
  if (isDisposableEmail(email)) {
    return {
      valid: false,
      error: "Please use a permanent email address. Temporary or disposable emails aren't allowed.",
    };
  }
  return { valid: true };
}
