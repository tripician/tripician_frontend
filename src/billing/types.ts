/** A renewal payment that is still being retried, or one that failed for good. */
export type PaymentIssueKind = 'past_due' | 'halted';

/** Who bills the plan. Absent from a server older than 3.2.0. */
export type BillingProvider = 'razorpay' | 'google_play' | 'app_store';

/** Why a purchase is refused here, as the server words it (customer messages §12). */
export type BillingRefusalCode =
  | 'ALREADY_SUBSCRIBED' | 'RESTRICTED' | 'WEB_ONLY' | 'RAZORPAY_RENEWAL_FAILING' | 'PLAY_DISABLED'
  | 'PRICE_CONFIRMATION_REQUIRED';

/**
 * What 3.2.0 adds beside the existing fields of /api/subscriptions/me and /api/billing/summary.
 * Every field is optional: an older server sends none of them, and then the website behaves as before.
 */
export interface BillingProviderFields {
  provider?: BillingProvider | null;
  /** Google Play sends "monthly" / "annual"; Razorpay records may say "yearly". */
  cycle?: 'monthly' | 'annual' | 'yearly' | null;
  /** What this subscriber pays per cycle (a Razorpay subscriber may keep an older price). */
  price?: number | null;
  currency?: string | null;
  /** When access ends if nothing more is paid. */
  accessEndsAt?: string | null;
  autoRenews?: boolean | null;
  /** True when a Razorpay subscriber pays less than today's price (D1). */
  legacyPrice?: boolean;
  /** Where the plan is managed. `url` is sent to the website only, for Google Play. */
  manage?: { kind: 'google_play' | 'website' | 'none'; url?: string | null } | null;
  /** Whether a website Pro checkout is allowed for this person now, and why not. */
  purchase?: {
    allowedHere: boolean;
    reason?: BillingRefusalCode | string | null;
    message?: string | null;
    availableFrom?: string | null;
    legacyPrice?: boolean;
  } | null;
  /** Active purchase restrictions ("purchases", "subscriptions"). */
  restrictions?: string[] | null;
}

/**
 * What the Billing tab says about the plan. Money is in the currency given, and dates are UTC instants.
 *
 * The server leaves nulls out, and an older server sends none of the payment-failure
 * fields, so anything optional here may simply be absent. Compare with `!= null`.
 */
export interface BillingSummary extends BillingProviderFields {
  /** The plan in force: Basic once a plan stops granting, whatever was paid for. */
  planId: string;
  planName: string;
  status: string;
  /** Paid until. For a failed renewal this is already behind: see `graceEndsAt`. */
  renewsAt?: string | null;
  annual: boolean;
  canCancel: boolean;
  /** The next charge, or the overdue one while a renewal is failing. */
  nextChargeAmount?: number | null;
  currency: string;
  paymentIssue: boolean;
  groups: BillingGroup[];
  /** Past due only: when the plan stops if still unpaid. */
  graceEndsAt?: string | null;
  paymentIssueKind?: PaymentIssueKind | null;
  canChangeCard?: boolean;
  canPayAgain?: boolean;
  failureReason?: string | null;
}

/** A group the signed-in person administers and pays for. */
export interface BillingGroup {
  organizationId: string;
  name: string;
  planName: string;
  status: string;
  renewsAt?: string | null;
  paymentIssueKind?: PaymentIssueKind | null;
  graceEndsAt?: string | null;
}

/**
 * A renewal payment that failed, for the person or for a group they run, from
 * GET /api/subscriptions/payment-issues. Personal first, then groups.
 */
export interface PaymentIssue {
  /** Absent for the person's own plan. */
  organizationId?: string | null;
  groupName?: string | null;
  /** The plan that failed, not the plan in force (which is Basic once it has stopped). */
  planId: string;
  planName: string;
  kind: PaymentIssueKind;
  /** The end of the last period actually paid for. */
  paidUntil?: string | null;
  /** Past due only: when the plan stops unless a payment goes through. */
  graceEndsAt?: string | null;
  failureReason?: string | null;
  /** One cycle's price. */
  amount?: number | null;
  currency: string;
  annual: boolean;
  /** A new card can go on the failing subscription while Razorpay still retries it, and only for a card. */
  canChangeCard: boolean;
  canPayAgain: boolean;
  /**
   * What this subscription last cost. Paying again keeps that price while Razorpay still
   * has the plan (D1); `amount` is today's price. Absent from a server older than 3.2.0.
   */
  lastPaidAmount?: number | null;
}

export type BillingItemStatus = 'paid' | 'failed' | 'refund_pending' | 'refunded' | 'partially_refunded';

/** One line of payment history, whatever it was for. */
export interface BillingItem {
  id: string;
  kind: 'plan' | 'group_plan' | 'credits' | 'book';
  description: string;
  periodStart: string | null;
  periodEnd: string | null;
  amount: number;
  currency: string;
  status: BillingItemStatus;
  failureReason: string | null;
  reference: string | null;
  occurredAt: string;
  groupName: string | null;
}
