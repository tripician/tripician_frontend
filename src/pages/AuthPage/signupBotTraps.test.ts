import { describe, it, expect } from 'vitest';
import { botTrapFields } from './signupBotTraps';

describe('botTrapFields', () => {
  it('sends the trap as typed and how long the form was open', () => {
    expect(botTrapFields('', 1000, 15_400.6)).toEqual({ trap: '', formOpenMs: 14_401 });
    expect(botTrapFields('https://spam.example', 0, 120)).toEqual({ trap: 'https://spam.example', formOpenMs: 120 });
  });

  it('measures from performance.now() by default', () => {
    const openedAt = performance.now();
    const { formOpenMs } = botTrapFields('', openedAt);
    expect(formOpenMs).toBeGreaterThanOrEqual(0);
    expect(formOpenMs).toBeLessThan(1000);
  });
});
