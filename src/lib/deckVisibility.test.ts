import { describe, expect, it } from 'vitest';
import { decksHidden } from './deckVisibility';

describe('decksHidden', () => {
  it('hides decks from players while the event runs', () => {
    expect(decksHidden({ canEdit: false, eventFinished: false })).toBe(true);
  });
  it('keeps decks visible to organizers while the event runs', () => {
    expect(decksHidden({ canEdit: true, eventFinished: false })).toBe(false);
  });
  it('shows decks to everyone once the event is finished', () => {
    expect(decksHidden({ canEdit: false, eventFinished: true })).toBe(false);
    expect(decksHidden({ canEdit: true, eventFinished: true })).toBe(false);
  });
});
