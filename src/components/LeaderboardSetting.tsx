interface LeaderboardToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

/** The organizer's switch for whether an event's results go into the
 *  leaderboard and player stats. On by default; turn it off for a casual
 *  night or a test run. Can be flipped any time, even after the event. */
export function LeaderboardToggle({
  checked,
  onChange,
  disabled,
}: LeaderboardToggleProps) {
  return (
    <label className="tk-leaderboard-toggle">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      Count toward leaderboard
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
