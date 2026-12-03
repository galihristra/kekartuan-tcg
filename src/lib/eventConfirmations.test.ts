import { describe, expect, it } from 'vitest';
import { confirmationCopy, createEventCopy } from './eventConfirmations';

const swiss = { mode: 'swiss' as const, eventName: 'Weekly Cup' };

describe('confirmationCopy', () => {
  it('asks to start round 1 of a Swiss event', () => {
    const copy = confirmationCopy('startRound', {
      ...swiss,
      round: 0,
      hasBracket: false,
    });
    expect(copy.title).toBe('Start round 1?');
    expect(copy.confirmLabel).toBe('Start round 1');
    expect(copy.danger).toBe(false);
  });

  it('treats starting the next round as finishing the current one', () => {
    const copy = confirmationCopy('startRound', {
      ...swiss,
      round: 2,
      hasBracket: false,
    });
    expect(copy.title).toBe('Finish round 2 and start round 3?');
    expect(copy.body).toContain("Round 2 results can't be changed");
    expect(copy.body).toContain('current standings');
  });

  it('words league rounds from the schedule', () => {
    const start = confirmationCopy('startRound', {
      mode: 'league',
      round: 0,
      eventName: 'League',
      hasBracket: false,
    });
    expect(start.title).toBe('Start the league?');
    const next = confirmationCopy('startRound', {
      mode: 'league',
      round: 1,
      eventName: 'League',
      hasBracket: false,
    });
    expect(next.body).toContain('league schedule');
  });

  it('warns that re-seeding a bracket clears its results', () => {
    const generate = confirmationCopy('generateBracket', {
      mode: 'single',
      round: 0,
      eventName: 'Top Cut',
      hasBracket: false,
    });
    expect(generate.danger).toBe(false);
    const reseed = confirmationCopy('generateBracket', {
      mode: 'single',
      round: 1,
      eventName: 'Top Cut',
      hasBracket: true,
    });
    expect(reseed.danger).toBe(true);
    expect(reseed.body).toContain('cleared');
  });

  it('keeps "Keep event" as the way out of cancelling or deleting', () => {
    for (const action of ['cancelEvent', 'deleteEvent'] as const) {
      const copy = confirmationCopy(action, {
        ...swiss,
        round: 0,
        hasBracket: false,
      });
      expect(copy.cancelLabel).toBe('Keep event');
      expect(copy.danger).toBe(true);
      expect(copy.body).toContain('"Weekly Cup"');
    }
  });

  it('falls back to "This event" for a blank name', () => {
    const copy = confirmationCopy('cancelEvent', {
      ...swiss,
      eventName: '  ',
      round: 1,
      hasBracket: false,
    });
    expect(copy.body.startsWith('This event will move')).toBe(true);
  });
});

describe('createEventCopy', () => {
  it('names the event and its format', () => {
    const copy = createEventCopy('Weekly Cup', 'Swiss Bo1');
    expect(copy.body).toContain('"Weekly Cup", a Swiss Bo1 event');
    expect(copy.confirmLabel).toBe('Create event');
    expect(copy.body).not.toContain('leaderboard');
  });

  it('says when the event stays off the leaderboard', () => {
    const copy = createEventCopy('Casual Night', 'Swiss Bo1', false);
    expect(copy.body).toContain("It won't count toward the leaderboard.");
  });
});
