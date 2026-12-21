/**
 * The sign-up form's two bot traps. The backend checks them (SignUpBotTraps)
 * and refuses the sign-up when either trips:
 *  - `trap`: a field people never see, so it stays empty; bots that fill every
 *    field type into it.
 *  - `formOpenMs`: how long the form was open. Nobody types a name, an email
 *    and a password twice in under two seconds.
 * Bots driving the form sent the placeholder text ("Alex Smith",
 * you@example.com) as their details in December 2026.
 */
export interface BotTrapFields {
  trap: string;
  formOpenMs: number;
}

/** `openedAt` and `now` come from performance.now(), which a clock change cannot move. */
export function botTrapFields(trapValue: string, openedAt: number, now: number = performance.now()): BotTrapFields {
  return { trap: trapValue, formOpenMs: Math.round(now - openedAt) };
}
