import type { Mode } from './eventStore';

/** Event steps the organizer confirms before they happen. */
export type EventAction =
  | 'startRound'
  | 'generateBracket'
  | 'finishEvent'
  | 'closeEvent'
  | 'cancelEvent'
  | 'deleteEvent';

export interface ConfirmationCopy {
  title: string;
  body: string;
  confirmLabel: string;
  /** Overrides the default "Cancel", where that would read like the action. */
  cancelLabel?: string;
  danger: boolean;
}

interface EventSnapshot {
  mode: Mode;
  /** The round being played now; 0 before the event starts. */
  round: number;
  eventName: string;
  /** Whether a single or double elimination bracket has been generated. */
  hasBracket: boolean;
}

function displayName(eventName: string): string {
  const trimmed = eventName.trim();
  if (trimmed === '') return 'This event';
  return `"${trimmed}"`;
}

function startRoundCopy({ mode, round }: EventSnapshot): ConfirmationCopy {
  if (round === 0 && mode === 'league') {
    return {
      title: 'Start the league?',
      body: 'The full round-robin schedule is drawn, the roster locks and registration closes.',
      confirmLabel: 'Start league',
      danger: false,
    };
  }
  if (round === 0) {
    return {
      title: 'Start round 1?',
      body: 'Round 1 pairings are drawn at random and registration closes. Late players can still be added between rounds.',
      confirmLabel: 'Start round 1',
      danger: false,
    };
  }
  const next = round + 1;
  const pairedFrom =
    mode === 'league'
      ? `Round ${next} matches come from the league schedule.`
      : `Round ${next} is paired from the current standings.`;
  return {
    title: `Finish round ${round} and start round ${next}?`,
    body: `Round ${round} results can't be changed after this. ${pairedFrom}`,
    confirmLabel: `Start round ${next}`,
    danger: false,
  };
}

function generateBracketCopy({ hasBracket }: EventSnapshot): ConfirmationCopy {
  if (hasBracket) {
    return {
      title: 'Re-seed and restart the bracket?',
      body: "Every reported result is cleared and a fresh bracket is drawn from the roster order. This can't be undone.",
      confirmLabel: 'Restart bracket',
      danger: true,
    };
  }
  return {
    title: 'Generate the bracket?',
    body: 'Seeds follow the roster order (player 1 = top seed). The roster locks and registration closes.',
    confirmLabel: 'Generate bracket',
    danger: false,
  };
}

/** The wording of the confirmation shown before `action` runs. */
export function confirmationCopy(
  action: EventAction,
  event: EventSnapshot,
): ConfirmationCopy {
  const name = displayName(event.eventName);
  switch (action) {
    case 'startRound':
      return startRoundCopy(event);
    case 'generateBracket':
      return generateBracketCopy(event);
    case 'finishEvent':
      return {
        title: 'Finish this event?',
        body: "Results lock and the standings become final. This can't be undone.",
        confirmLabel: 'Finish event',
        danger: false,
      };
    case 'closeEvent':
      return {
        title: 'Close out this event?',
        body: `${name} moves to Past events, where its results stay viewable, and you go back to the events list.`,
        confirmLabel: 'Finish event',
        danger: false,
      };
    case 'cancelEvent':
      return {
        title: 'Cancel this event?',
        body: `${name} will move to Past events. This can't be undone.`,
        confirmLabel: 'Cancel event',
        cancelLabel: 'Keep event',
        danger: true,
      };
    case 'deleteEvent':
      return {
        title: 'Delete this event?',
        body: `${name} never started, so it will be deleted outright along with any sign-ups. This can't be undone.`,
        confirmLabel: 'Delete event',
        cancelLabel: 'Keep event',
        danger: true,
      };
  }
}

/** The wording of the confirmation shown before a new event is created.
 *  `eventName` is the name it will get (blank names are filled in first), and
 *  `formatLabel` what the organizer picked, e.g. "Swiss Bo1". */
export function createEventCopy(
  eventName: string,
  formatLabel: string,
  inLeaderboard = true,
): ConfirmationCopy {
  let body = `"${eventName}", a ${formatLabel} event, opens for registration right away. The format is fixed once players are added.`;
  // Only the unusual choice is worth a sentence: counting is the default.
  if (!inLeaderboard) body += " It won't count toward the leaderboard.";
  return {
    title: 'Create this event?',
    body,
    confirmLabel: 'Create event',
    danger: false,
  };
}
