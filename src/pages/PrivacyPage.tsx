import { Link } from 'react-router-dom';

/** Plain-language privacy policy. Google's OAuth consent screen requires a
 *  public link to one before the app can leave Testing mode. Keep it in step
 *  with what the app actually stores: supabase/schema.sql and the two
 *  localStorage users (src/hooks/useTheme.ts, src/lib/selfRegistration.ts). */
export default function PrivacyPage() {
  return (
    <div className="tk-panel tk-prose">
      <div className="tk-roundbar">
        <div className="tk-roundlabel">Privacy policy</div>
        <Link className="tk-btn ghost" to="/">
          Back to events
        </Link>
      </div>

      <p className="tk-hint">Last updated: 30 November 2026</p>

      <p>
        Kekartuan TCG is a community site for running and following local
        trading card game events. This page explains what information it
        collects, why, and who can see it.
      </p>

      <h3>Players</h3>
      <p>
        You don't need an account to join an event. When you register, we
        collect:
      </p>
      <ul>
        <li>
          <strong>Your name</strong> and <strong>deck</strong> (optional). Once
          an organizer admits you, these appear publicly on the event page:
          roster, pairings, results, standings and the event archive.
        </li>
        <li>
          <strong>Your email</strong> (optional). Only organizers can see it.
          It's never shown on the public event pages or the leaderboard. We use
          it to tell registrations apart, to stop duplicate sign-ups, and to
          keep your leaderboard results together across events.
        </li>
      </ul>
      <p>
        Organizers may also upload <strong>photos</strong> from an event, which
        are shown publicly with that event.
      </p>

      <h3>Organizers</h3>
      <p>
        Organizers sign in with Google. We receive the{' '}
        <strong>email address, name and profile picture</strong> on the Google
        account and use only the email, to check whether that account has
        organizer access. We never see or store your Google password, and we
        don't access anything else in your Google account.
      </p>

      <h3>Stored on your device</h3>
      <p>
        Your browser remembers your light/dark theme choice and which events
        you've registered for on this device. Signed-in organizers also get a
        login session. We don't use advertising or tracking cookies.
      </p>

      <h3>Where data is kept</h3>
      <p>
        The site is hosted on Vercel, and data is stored with Supabase. Neither
        is allowed to use it for anything other than running this site. We don't
        sell or share your information with anyone else.
      </p>

      <h3>How long we keep it</h3>
      <p>
        Registrations, results and photos stay with their event, including after
        it moves to the archive, until an organizer deletes the event.
      </p>

      <h3>Your choices</h3>
      <p>
        To have your email, name or photos removed from an event, or for any
        other privacy question, message us on Instagram at{' '}
        <a
          href="https://www.instagram.com/kekartuantcg/"
          target="_blank"
          rel="noreferrer"
        >
          @kekartuantcg
        </a>
        .
      </p>
    </div>
  );
}
