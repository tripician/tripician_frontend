import React from 'react';
import { useAuthToken } from '../hooks/useAuth0Token';
import { apiServices } from '../services/APIs/apiServices';
import { loadRazorpay, openRazorpaySubscription } from '../payments/razorpay';
import { waitForPlan } from '../pricing/planActivation';
import { serverMessage } from '../utils/apiError';
import { notifyBillingChanged } from './billingStatus';
import type { PaymentFixAction } from './paymentIssue';
import type { PaymentIssue } from './types';

export interface PaymentFix {
  /** What is running: opening the sheet for one of the fixes, or waiting for the plan to turn back on. */
  busy: PaymentFixAction | 'settling' | null;
  /** A refusal from the server, or what the sheet said went wrong. The fixes stay on offer. */
  error: string | null;
  /** How the payment is going, once there is something to say. */
  message: string | null;
  /** Money went through here, so neither fix is offered again, whatever the list still says. */
  paid: boolean;
  /**
   * Paying again can't keep the subscriber's previous price (D1): the question to ask
   * before anything is charged at today's price. Null otherwise.
   */
  priceChange: PriceChange | null;
  run: (action: PaymentFixAction, issue: PaymentIssue, options?: { confirmNewPrice?: boolean }) => Promise<void>;
  /** The person accepted today's price: pay again at it. */
  acceptNewPrice: () => Promise<void>;
  /** "Not now" on the price question: nothing is charged. */
  declineNewPrice: () => void;
  /** Forgets this attempt. A payment already on its way still settles, but says nothing here. */
  reset: () => void;
}

/** What the server said when paying again can't keep the previous price (409 PRICE_CONFIRMATION_REQUIRED). */
export interface PriceChange {
  issue: PaymentIssue;
  oldPrice: number | null;
  newPrice: number;
  annual: boolean;
  currency: string;
}

const COULD_NOT_OPEN = 'That payment could not be opened. Please try again.';

/** The price question from a refused pay-again, or null for any other refusal. */
export function priceChangeFrom(err: unknown, issue: PaymentIssue): PriceChange | null {
  const response = (err as { response?: { status?: number; data?: unknown } } | null)?.response;
  const body = response?.data as
    | { code?: unknown; oldPrice?: unknown; newPrice?: unknown; cycle?: unknown; currency?: unknown }
    | null | undefined;
  if (response?.status !== 409 || body?.code !== 'PRICE_CONFIRMATION_REQUIRED') return null;
  if (typeof body.newPrice !== 'number' || body.newPrice <= 0) return null;
  return {
    issue,
    oldPrice: typeof body.oldPrice === 'number' ? body.oldPrice : null,
    newPrice: body.newPrice,
    annual: body.cycle === 'annual' || body.cycle === 'yearly',
    currency: typeof body.currency === 'string' && body.currency ? body.currency : issue.currency,
  };
}

/**
 * Pays for a failed renewal, from the popup or the inline notice.
 *
 * `card` opens the failing subscription with a card change: Razorpay charges
 * the overdue renewal to the new card. `pay` opens a fresh subscription for the
 * same plan and period, by any method, which takes over from the failing one
 * once it is paid. Either way nothing is granted by the sheet: the plan comes
 * back when Razorpay tells the server, so this waits for the subscription to read
 * active again, then tells everything else showing the plan to read it again.
 */
export function usePaymentFix(): PaymentFix {
  const { token } = useAuthToken();
  const [busy, setBusy] = React.useState<PaymentFix['busy']>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const [paid, setPaid] = React.useState(false);
  const [priceChange, setPriceChange] = React.useState<PriceChange | null>(null);

  // Bumped by every attempt and every reset: an older attempt's outcome is not this one's to say.
  const attempt = React.useRef(0);
  // A payment settles after the sheet closes, so nothing is written once the screen is gone.
  const mounted = React.useRef(true);
  React.useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const current = (mine: number) => mounted.current && attempt.current === mine;

  const settle = async (mine: number, bearer: string, issue: PaymentIssue) => {
    const plan = issue.planName;
    if (current(mine)) {
      setBusy('settling');
      setError(null);
      setPaid(true);
      setMessage(`Payment received. Turning ${plan} back on…`);
    }

    const active = await waitForPlan({
      read: async () => (await apiServices.getMySubscription(bearer, issue.organizationId ?? undefined)).data?.status,
      wanted: 'active',
    });

    // Whatever became of this screen, every other one showing the plan reads it again.
    notifyBillingChanged();
    if (!current(mine)) return;
    setBusy(null);
    setMessage(active
      ? `You're all set. ${plan} is back on.`
      : `Payment received. ${plan} turns back on as soon as Razorpay confirms it.`);
  };

  const run = async (action: PaymentFixAction, issue: PaymentIssue, options: { confirmNewPrice?: boolean } = {}) => {
    if (!token || busy !== null) return;
    const mine = ++attempt.current;
    setBusy(action);
    setError(null);
    setMessage(null);
    setPriceChange(null);

    try {
      if (!(await loadRazorpay())) {
        if (current(mine)) setError('The payment window could not load. Check your connection and try again.');
        return;
      }

      const organizationId = issue.organizationId ?? undefined;
      const { data } = action === 'card'
        ? await apiServices.changeSubscriptionCard(token, organizationId)
        : await apiServices.retrySubscription(token, organizationId, options.confirmNewPrice === true);
      // Put off or closed while the server answered: no sheet nobody asked for.
      if (!current(mine)) return;
      // A refusal is a 400 and lands in the catch; this is for a 2xx that still says no.
      if (!data?.ok || !data.subscriptionId) {
        setError(data?.error ?? COULD_NOT_OPEN);
        return;
      }

      // Once a payment has gone through, nothing the sheet says afterwards may overwrite that.
      let done = false;
      openRazorpaySubscription({
        keyId: data.keyId,
        subscriptionId: data.subscriptionId,
        description: data.description ?? issue.planName,
        payer: { name: data.customerName, email: data.customerEmail, phone: data.customerPhone },
        cardChange: action === 'card',
        onPaid: () => { done = true; void settle(mine, token, issue); },
        onDismissed: () => {
          if (!done && current(mine)) setMessage((said) => said ?? 'No payment was taken.');
        },
        onFailed: (text) => { if (!done && current(mine)) setError(text); },
      });
    } catch (err) {
      if (!current(mine)) return;
      // The previous price can't be kept: ask first, never charge a new price silently (D1, §10.2).
      const question = action === 'pay' ? priceChangeFrom(err, issue) : null;
      if (question) setPriceChange(question);
      // A 404 from a server without these endpoints lands here too, as the plain line.
      else setError(serverMessage(err) ?? COULD_NOT_OPEN);
    } finally {
      if (current(mine)) setBusy((now) => (now === 'settling' ? now : null));
    }
  };

  const acceptNewPrice = async () => {
    const question = priceChange;
    if (!question) return;
    await run('pay', question.issue, { confirmNewPrice: true });
  };

  const declineNewPrice = () => {
    setPriceChange(null);
    setMessage('No payment was taken.');
  };

  const reset = () => {
    attempt.current += 1;
    setBusy(null);
    setError(null);
    setMessage(null);
    setPaid(false);
    setPriceChange(null);
  };

  return { busy, error, message, paid, priceChange, run, acceptNewPrice, declineNewPrice, reset };
}
