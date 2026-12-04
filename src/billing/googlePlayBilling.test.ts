import { describe, it, expect } from 'vitest';
import {
  ALREADY_PRO_THROUGH_GOOGLE_PLAY,
  GOOGLE_PLAY_SUBSCRIPTIONS_URL,
  cycleLabel,
  googlePlayStatusSentence,
  keptPriceLine,
  manageInGooglePlayUrl,
  missingHistoryNote,
  priceChangeQuestion,
} from './billingLabels';
import { priceChangeFrom } from './usePaymentFix';
import type { BillingSummary, PaymentIssue } from './types';

// Words checked against the approved customer messages (rev 3, §9 and §10).

const NOW = new Date('2026-12-10T06:00:00Z');

const play = (overrides: Partial<BillingSummary> = {}): BillingSummary => ({
  planId: 'pro',
  planName: 'Tripician Pro',
  status: 'active',
  renewsAt: '2027-01-05T00:00:00Z',
  annual: false,
  canCancel: false,
  nextChargeAmount: null,
  currency: 'INR',
  paymentIssue: false,
  groups: [],
  provider: 'google_play',
  cycle: 'monthly',
  accessEndsAt: '2027-01-05T00:00:00Z',
  manage: { kind: 'google_play', url: 'https://play.google.com/store/account/subscriptions?sku=tripician_pro&package=com.tripicianapp' },
  ...overrides,
});

const issue = (overrides: Partial<PaymentIssue> = {}): PaymentIssue => ({
  planId: 'pro',
  planName: 'Tripician Pro',
  kind: 'halted',
  currency: 'INR',
  annual: false,
  amount: 149,
  canChangeCard: false,
  canPayAgain: true,
  ...overrides,
});

describe('googlePlayStatusSentence (§9.1–9.4)', () => {
  it('9.1 active', () => {
    expect(googlePlayStatusSentence(play(), NOW))
      .toBe('Tripician Pro · Monthly · Renews on 5 Jan 2027. Billed through Google Play.');
    expect(googlePlayStatusSentence(play({ cycle: 'annual' }), NOW))
      .toBe('Tripician Pro · Yearly · Renews on 5 Jan 2027. Billed through Google Play.');
  });

  it('9.2 renewal cancelled', () => {
    expect(googlePlayStatusSentence(play({ status: 'cancelled' }), NOW))
      .toBe('Renewal cancelled. Tripician Pro stays on until 5 Jan 2027. You can renew any time in Google Play.');
  });

  it('9.3 payment failed, in grace', () => {
    expect(googlePlayStatusSentence(play({ status: 'past_due', accessEndsAt: '2026-12-15T00:00:00Z' }), NOW))
      .toBe("Google Play couldn't take your last payment. Tripician Pro stays on until 15 Dec 2026. Update your payment method in Google Play.");
  });

  it('9.4 on hold, with and without a date Google gave', () => {
    expect(googlePlayStatusSentence(play({ status: 'halted', planId: 'basic', accessEndsAt: '2027-01-01T00:00:00Z' }), NOW))
      .toBe("Tripician Pro is paused because Google Play couldn't take your payment. Update your payment method in Google Play by 1 Jan 2027 to get it back.");
    expect(googlePlayStatusSentence(play({ status: 'halted', planId: 'basic', accessEndsAt: '2026-12-01T00:00:00Z', renewsAt: '2026-12-01T00:00:00Z' }), NOW))
      .toBe("Tripician Pro is paused because Google Play couldn't take your payment. Update your payment method in Google Play to restore your Pro access.");
  });

  it('leaves Razorpay subscribers, older servers and ended plans to the usual sentence', () => {
    expect(googlePlayStatusSentence(play({ provider: 'razorpay' }), NOW)).toBeNull();
    expect(googlePlayStatusSentence(play({ provider: undefined }), NOW)).toBeNull();
    expect(googlePlayStatusSentence(play({ status: 'completed', planId: 'basic' }), NOW)).toBeNull();
    expect(googlePlayStatusSentence(play({ status: 'cancelled', accessEndsAt: '2026-12-01T00:00:00Z', renewsAt: '2026-12-01T00:00:00Z' }), NOW)).toBeNull();
  });
});

describe('Manage in Google Play', () => {
  it('uses the server link only when it is Google Play’s own', () => {
    expect(manageInGooglePlayUrl(play())).toContain('sku=tripician_pro');
    expect(manageInGooglePlayUrl(play({ manage: { kind: 'google_play', url: 'https://evil.example/play' } }))).toBe(GOOGLE_PLAY_SUBSCRIPTIONS_URL);
    expect(manageInGooglePlayUrl(null)).toBe(GOOGLE_PLAY_SUBSCRIPTIONS_URL);
  });

  it('9.6 matches the server’s refusal word for word', () => {
    expect(ALREADY_PRO_THROUGH_GOOGLE_PLAY).toBe('You already have Tripician Pro through Google Play. Manage it in Google Play.');
  });

  it('labels cycles from either provider', () => {
    expect(cycleLabel('monthly')).toBe('Monthly');
    expect(cycleLabel('annual')).toBe('Yearly');
    expect(cycleLabel('yearly')).toBe('Yearly');
    expect(cycleLabel(null)).toBeNull();
  });

  it('never points a Google Play subscriber at Razorpay for missing payments', () => {
    expect(missingHistoryNote(play(), 0)).not.toContain('Razorpay');
  });
});

describe('paying again at the subscriber’s own price (§10, D1)', () => {
  it('10.1 says the kept price when it is lower than today’s', () => {
    expect(keptPriceLine(issue({ lastPaidAmount: 74.5 }))).toBe("You'll be charged ₹74.50 a month, the same price as before.");
    expect(keptPriceLine(issue({ lastPaidAmount: 649, amount: 1299, annual: true }))).toBe("You'll be charged ₹649 a year, the same price as before.");
  });

  it('10.1 says nothing extra at today’s price or without a record', () => {
    expect(keptPriceLine(issue({ lastPaidAmount: 149 }))).toBeNull();
    expect(keptPriceLine(issue({ lastPaidAmount: null }))).toBeNull();
    expect(keptPriceLine(issue({ lastPaidAmount: 74.5, amount: null }))).toBeNull();
  });

  it('10.2 asks before charging a new price', () => {
    expect(priceChangeQuestion({ oldPrice: 74.5, newPrice: 149, annual: false, currency: 'INR' })).toEqual({
      title: "Your previous price isn't available",
      body: 'Your previous price (₹74.50 a month) is no longer available. Continue at ₹149 a month?',
      confirm: 'Continue at ₹149',
      decline: 'Not now',
    });
  });

  it('reads the question from the server’s 409 and nothing else', () => {
    const conflict = { response: { status: 409, data: { code: 'PRICE_CONFIRMATION_REQUIRED', oldPrice: 74.5, newPrice: 149, cycle: 'monthly', currency: 'INR' } } };
    expect(priceChangeFrom(conflict, issue())).toMatchObject({ oldPrice: 74.5, newPrice: 149, annual: false, currency: 'INR' });
    expect(priceChangeFrom({ response: { status: 409, data: { code: 'ALREADY_SUBSCRIBED' } } }, issue())).toBeNull();
    expect(priceChangeFrom({ response: { status: 400, data: { message: 'no' } } }, issue())).toBeNull();
    expect(priceChangeFrom(new Error('network'), issue())).toBeNull();
  });
});
