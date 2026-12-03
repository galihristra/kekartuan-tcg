interface LeaderboardToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Once the event is finished its results are settled, so the choice can
   *  no longer be changed (and points can't quietly come and go). */
  locked?: boolean;
}

/** The organizer's switch for whether an event's (or one player's) results
 *  go into the leaderboard and player stats. On by default; turn it off for a
 *  casual night or someone playing for fun. Locks when the event finishes. */
export function LeaderboardToggle({
  checked,
  onChange,
  locked = false,
}: LeaderboardToggleProps) {
  return (
    <label
      className={`tk-leaderboard-toggle ${locked ? 'is-locked' : ''}`}
      title={locked ? 'Locked once the event is finished' : undefined}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={locked}
        onChange={(e) => onChange(e.target.checked)}
      />
      Count toward leaderboard
      {locked && <span className="tk-hint">locked</span>}
    </label>
  );
}

/** Next to the format badge on an event left off the leaderboard, so players
 *  aren't left wondering why their result never showed up there. */
export function NotRankedBadge() {
  return (
    <span
      className="tk-format-badge tk-format-badge--muted"
      title="This event's results don't count toward the leaderboard or player stats."
    >
      Not on leaderboard
    </span>
  );
}
