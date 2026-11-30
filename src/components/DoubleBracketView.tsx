import { useState } from 'react';
import type {
  DoubleEliminationBracket,
  GrandFinalMatch,
  LBMatch,
  Player,
} from '../engine/tournament';
import { singleRoundLabels } from '../lib/bracketLabels';
import { nameOf } from '../lib/bracketHelpers';
import BracketView from './BracketView';
import Modal from './Modal';

const SLOTS = ['p1Id', 'p2Id'] as const;

interface MatchSlotsProps {
  match: LBMatch | GrandFinalMatch;
  playerMap: Record<string, Player>;
  readOnly: boolean;
  onPick: (result: PendingResult) => void;
}

/** A winner the organizer has tapped but not yet confirmed. */
interface PendingResult {
  matchId: string;
  winnerId: string;
  loserId: string;
}

/** Both slots of one match; a slot is clickable once both players are in. */
function MatchSlots({ match, playerMap, readOnly, onPick }: MatchSlotsProps) {
  return SLOTS.map((slot) => {
    const pid = match[slot];
    const otherId = slot === 'p1Id' ? match.p2Id : match.p1Id;
    const isWinner = !!match.winnerId && match.winnerId === pid;
    const canClick = !readOnly && !!pid && !!otherId && !match.winnerId;
    return (
      <div
        key={slot}
        className={`tk-bslot ${isWinner ? 'winner' : ''} ${!pid ? 'empty' : ''} ${canClick ? 'clickable' : ''}`}
        role={canClick ? 'button' : undefined}
        tabIndex={canClick ? 0 : undefined}
        onClick={() =>
          canClick &&
          onPick({ matchId: match.id, winnerId: pid, loserId: otherId })
        }
      >
        <span>{nameOf(playerMap, pid)}</span>
        {isWinner && <span className="tk-bwin">W</span>}
      </div>
    );
  });
}

interface DoubleBracketViewProps {
  bracket: DoubleEliminationBracket;
  playerMap: Record<string, Player>;
  onReport: (matchId: string, winnerId: string) => void;
  readOnly: boolean;
}

/** Winners' bracket, losers' bracket and grand final (plus reset, if played).
 *  Every result is confirmed before it's reported, as in `BracketView`. */
export default function DoubleBracketView({
  bracket,
  playerMap,
  onReport,
  readOnly,
}: DoubleBracketViewProps) {
  const [pending, setPending] = useState<PendingResult | null>(null);
  const closeConfirm = () => setPending(null);
  const confirmResult = () => {
    if (pending) onReport(pending.matchId, pending.winnerId);
    setPending(null);
  };

  return (
    <>
      <h3 className="tk-section-title">Winners' Bracket</h3>
      <BracketView
        rounds={bracket.wbRounds}
        roundLabels={singleRoundLabels(bracket.wbRounds.length)}
        playerMap={playerMap}
        onReport={onReport}
        readOnly={readOnly}
      />

      <h3 className="tk-section-title">Losers' Bracket</h3>
      <div className="tk-lbwrap">
        {bracket.lbRounds.map((lbRound, ri) => (
          <div className="tk-lbcol" key={ri}>
            <div className="tk-bcol-label">LB {ri + 1}</div>
            {lbRound.matches.map((m) => (
              <div className="tk-bmatch tk-bmatch--static" key={m.id}>
                <MatchSlots
                  match={m}
                  playerMap={playerMap}
                  readOnly={readOnly}
                  onPick={setPending}
                />
              </div>
            ))}
          </div>
        ))}
      </div>

      <h3 className="tk-section-title">Grand Final</h3>
      <div className="tk-gf">
        <div className="tk-bmatch">
          <MatchSlots
            match={bracket.grandFinal}
            playerMap={playerMap}
            readOnly={readOnly}
            onPick={setPending}
          />
        </div>
        {bracket.grandFinalReset.active && (
          <div className="tk-bmatch">
            <div className="tk-reset-label">BRACKET RESET</div>
            <MatchSlots
              match={bracket.grandFinalReset}
              playerMap={playerMap}
              readOnly={readOnly}
              onPick={setPending}
            />
          </div>
        )}
      </div>

      <Modal open={!!pending} onClose={closeConfirm} title="Confirm winner">
        {pending && (
          <>
            <p className="tk-hint tk-bconfirm-text">
              <b className="tk-gold">{nameOf(playerMap, pending.winnerId)}</b>{' '}
              beats <b>{nameOf(playerMap, pending.loserId)}</b> and advances.
            </p>
            <div className="tk-modal-actions">
              <button className="tk-btn ghost" onClick={closeConfirm}>
                Cancel
              </button>
              <button className="tk-btn" onClick={confirmResult} autoFocus>
                Confirm
              </button>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}
