import { describe, it, expect } from 'vitest';
import {
  NO_MAIL_ERROR,
  isDisposableEmail,
  isTestOrReservedEmail,
  validateEmailFormat,
  validateSignupEmail,
} from './emailValidation';

const production = { allowTestDomains: false };
const devServer = { allowTestDomains: true };

describe('validateSignupEmail', () => {
  it.each([
    'you@example.com',
    'someone@test.com',
    'someone@dev.com',
    'someone@example.org',
    'someone@mail.example.net',
    'someone@shop.test',
    'someone@printer.local',
    'someone@corp.internal',
  ])('refuses %s in production: no code could ever reach it', (email) => {
    expect(validateSignupEmail(email, production)).toEqual({ valid: false, error: NO_MAIL_ERROR });
  });

  it('lets the team sign up with test domains on the dev server', () => {
    expect(validateSignupEmail('you@example.com', devServer)).toEqual({ valid: true });
    expect(validateSignupEmail('someone@test.com', devServer)).toEqual({ valid: true });
  });

  it.each([
    'michele.a1@worryion.com',
    'someone@gmail.com',
    'someone@mycompany.dev',
    'someone@notyopmail.com',
    'Someone@Outlook.COM',
  ])('lets %s through', (email) => {
    expect(validateSignupEmail(email, production)).toEqual({ valid: true });
  });

  it('refuses disposable providers and their subdomains', () => {
    for (const email of ['someone@yopmail.com', 'someone@mail.yopmail.com']) {
      const result = validateSignupEmail(email, production);
      expect(result.valid).toBe(false);
      expect(result.error).toMatch(/disposable/);
    }
  });

  it('checks the shape first', () => {
    expect(validateSignupEmail('', production).error).toBe('Please enter your email address.');
    expect(validateSignupEmail('someone@localhost', production).error).toBe('Please enter a valid email address.');
  });
});

describe('the domain lists', () => {
  it('treats a real .dev or .com domain as real', () => {
    expect(isTestOrReservedEmail('someone@mycompany.dev')).toBe(false);
    expect(isTestOrReservedEmail('someone@contest.com')).toBe(false);
    expect(isTestOrReservedEmail('someone@sub.test.com')).toBe(true);
  });

  it('matches disposable providers by domain, not by suffix text', () => {
    expect(isDisposableEmail('someone@notyopmail.com')).toBe(false);
    expect(isDisposableEmail('someone@inbox.yopmail.com')).toBe(true);
  });

  it('leaves sign-in alone: format only', () => {
    expect(validateEmailFormat('you@example.com')).toEqual({ valid: true });
  });
});
