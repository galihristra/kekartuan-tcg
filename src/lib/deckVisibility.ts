import { createContext, useContext } from 'react';

/** Whether the decks in an event stay hidden from this viewer.
 *
 *  While an event runs, a deck an organizer has entered would tell the other
 *  players what they're about to face. So until the event is finished, only
 *  organizers (who enter and fix decks) see them. Once it's finished, everyone
 *  does, as before. */
export function decksHidden({
  canEdit,
  eventFinished,
}: {
  canEdit: boolean;
  eventFinished: boolean;
}): boolean {
  if (eventFinished) return false;
  return !canEdit;
}

/** True inside a live event whose decks the viewer may not see yet (see
 *  `decksHidden`). Every place that draws a deck reads it, so the roster,
 *  pairings, standings, the result modal and the share image all follow one
 *  switch. Defaults to shown: past events and the leaderboard only hold
 *  finished events. */
const DecksHiddenContext = createContext(false);

export const DecksHiddenProvider = DecksHiddenContext.Provider;

export function useDecksHidden(): boolean {
  return useContext(DecksHiddenContext);
}
