import { useState } from 'react';
import type { Player } from '../engine/tournament';
import { playerCounts } from '../lib/eventStore';
import type { PlayerEntryEdit } from '../lib/playerEntry';
import DeckSlots from './DeckSlots';
import { LeaderboardToggle } from './LeaderboardSetting';
import Modal from './Modal';

interface DeckEditModalProps {
  open: boolean;
  onClose: () => void;
  eventName: string;
  player: Player;
  /** Whether the event as a whole counts. When it doesn't, the player's own
   *  switch has no effect, so the modal says so. */
  eventInLeaderboard: boolean;
  /** True once the event is finished: the player's choice is settled. */
  leaderboardLocked: boolean;
  onSave: (edit: PlayerEntryEdit) => void;
}

export default function DeckEditModal({
  open,
  onClose,
  eventName,
  player,
  eventInLeaderboard,
  leaderboardLocked,
  onSave,
}: DeckEditModalProps) {
  const [slot1, setSlot1] = useState<string | null>(
    player.deckPokemon1 ?? null,
  );
  const [slot2, setSlot2] = useState<string | null>(
    player.deckPokemon2 ?? null,
  );
  const [counts, setCounts] = useState(playerCounts(player));

  let leaderboardHint = `${player.name}'s result here won't count toward their leaderboard points or stats. Everyone else keeps their place.`;
  if (!eventInLeaderboard) {
    leaderboardHint = 'This whole event is off the leaderboard.';
  } else if (counts) {
    leaderboardHint = '';
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Edit ${player.name}'s deck for ${eventName}`}
      className="tk-modal--wide"
    >
      <DeckSlots
        slot1={slot1}
        slot2={slot2}
        onChange1={setSlot1}
        onChange2={setSlot2}
      />
      <div className="tk-player-leaderboard">
        <LeaderboardToggle
          checked={counts}
          onChange={setCounts}
          locked={leaderboardLocked}
        />
        {leaderboardHint && (
          <p className="tk-hint tk-player-leaderboard-hint">
            {leaderboardHint}
          </p>
        )}
      </div>
      <button
        className="tk-btn tk-deck-save"
        onClick={() =>
          onSave({
            deckPokemon1: slot1,
            deckPokemon2: slot2,
            countsTowardLeaderboard: counts,
          })
        }
      >
        Save
      </button>
    </Modal>
  );
}
