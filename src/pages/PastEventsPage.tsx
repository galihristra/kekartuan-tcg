import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { computeStandings } from '../engine/tournament';
import { MATCH_FORMAT_LABELS, MODE_LABELS } from '../components/FormatBadge';
import { listArchivedEvents, matchFormatOf } from '../lib/eventStore';
import type { ArchivedEventSummary } from '../lib/eventStore';

const PAGE_SIZE = 10;

type StatusFilter = 'all' | 'finished' | 'cancelled';
const STATUS_OPTIONS: [StatusFilter, string][] = [
  ['all', 'All'],
  ['finished', 'Finished'],
  ['cancelled', 'Cancelled'],
];

function parseStatus(v: string | null): StatusFilter {
  return v === 'finished' || v === 'cancelled' ? v : 'all';
}

/** A format as players think of it: Swiss splits into Bo1 and Bo3 (they rank
 *  on different tiebreaks), the other modes stand alone. */
const FORMAT_OPTIONS: [string, string][] = [
  ['swiss-bo1', `${MODE_LABELS.swiss} ${MATCH_FORMAT_LABELS.bo1}`],
  ['swiss-bo3', `${MODE_LABELS.swiss} ${MATCH_FORMAT_LABELS.bo3}`],
  ['league', MODE_LABELS.league],
  ['single', MODE_LABELS.single],
  ['double', MODE_LABELS.double],
];
const FORMAT_LABELS = Object.fromEntries(FORMAT_OPTIONS);
const ALL_FORMATS = 'all';

function formatKeyOf(ev: ArchivedEventSummary): string {
  const { mode } = ev.state;
  return mode === 'swiss' ? `swiss-${matchFormatOf(ev.state)}` : mode;
}

type ArchiveRow = {
  ev: ArchivedEventSummary;
  champion: string;
  format: string;
  /** Lower-cased text the search box matches against. */
  haystack: string;
};

function toRow(ev: ArchivedEventSummary): ArchiveRow {
  const st = computeStandings(ev.state.players, ev.state.matches);
  const champion = !ev.state.eventFinished
    ? 'cancelled'
    : st[0]
      ? `🏆 ${st[0].name}`
      : 'no results';
  const format = formatKeyOf(ev);
  const haystack = [
    ev.name,
    ev.location,
    champion,
    ...ev.state.players.map((p) => p.name),
  ]
    .join('\n')
    .toLowerCase();
  return { ev, champion, format, haystack };
}

function matchesStatus(r: ArchiveRow, status: StatusFilter): boolean {
  return (
    status === 'all' || (status === 'finished') === r.ev.state.eventFinished
  );
}

function matchesFormat(r: ArchiveRow, format: string): boolean {
  return format === ALL_FORMATS || r.format === format;
}

interface PastEventsPageProps {
  isAdmin: boolean;
}

/** The archive index: every finished or cancelled event, newest first. */
export default function PastEventsPage({ isAdmin }: PastEventsPageProps) {
  const [archived, setArchived] = useState<ArchivedEventSummary[] | null>(null);
  // Search and page live in the URL so opening an event and coming back
  // lands on the same page of results.
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const status = parseStatus(params.get('status'));
  const formatParam = params.get('format');
  const format =
    formatParam && formatParam in FORMAT_LABELS ? formatParam : ALL_FORMATS;
  const requestedPage = Number(params.get('page')) || 1;

  useEffect(() => {
    listArchivedEvents()
      .then(setArchived)
      .catch((e) => {
        console.error('Failed to list events', e);
        setArchived([]);
      });
  }, []);

  const rows = useMemo(() => (archived ?? []).map(toRow), [archived]);

  // Each control counts what it would show given the other one, so the
  // numbers always match the list you'd get by clicking.
  const statusCounts = useMemo(() => {
    const pool = rows.filter((r) => matchesFormat(r, format));
    const finished = pool.filter((r) => r.ev.state.eventFinished).length;
    return {
      all: pool.length,
      finished,
      cancelled: pool.length - finished,
    };
  }, [rows, format]);

  const formatCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows.filter((r) => matchesStatus(r, status))) {
      counts.set(r.format, (counts.get(r.format) ?? 0) + 1);
    }
    return counts;
  }, [rows, status]);
  // Only offer formats that have actually been played.
  const formatsPlayed = FORMAT_OPTIONS.filter(([key]) =>
    rows.some((r) => r.format === key),
  );

  const filtered = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter(
      (r) =>
        matchesStatus(r, status) &&
        matchesFormat(r, format) &&
        terms.every((t) => r.haystack.includes(t)),
    );
  }, [rows, query, status, format]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, requestedPage), pageCount);
  const start = (page - 1) * PAGE_SIZE;
  const visible = filtered.slice(start, start + PAGE_SIZE);

  const update = (next: {
    q?: string;
    status?: StatusFilter;
    format?: string;
    page?: number;
  }) => {
    const p = new URLSearchParams(params);
    const q = next.q ?? query;
    const st = next.status ?? status;
    const pg = next.page ?? page;
    if (q) p.set('q', q);
    else p.delete('q');
    if (st !== 'all') p.set('status', st);
    else p.delete('status');
    const fmt = next.format ?? format;
    if (fmt !== ALL_FORMATS) p.set('format', fmt);
    else p.delete('format');
    if (pg > 1) p.set('page', String(pg));
    else p.delete('page');
    // Typing shouldn't flood the history; page jumps should be undoable.
    setParams(p, { replace: next.q !== undefined });
  };

  const goTo = (pg: number) => {
    update({ page: pg });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="tk-panel">
      <div className="tk-roundbar">
        <div className="tk-roundlabel">Past events</div>
        {/* Visitors have no events list to go back to. */}
        {isAdmin && (
          <Link className="tk-btn ghost" to="/">
            Back to events
          </Link>
        )}
      </div>
      {archived === null ? (
        <div className="tk-loading">Loading…</div>
      ) : rows.length === 0 ? (
        <div className="tk-empty tk-empty--spaced">
          No archived events yet. Finish an event and start a new one, and it'll
          show up here.
        </div>
      ) : (
        <>
          <div className="tk-archive-filters">
            <div
              className="tk-segmented"
              role="group"
              aria-label="Filter by result"
            >
              {STATUS_OPTIONS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={status === value}
                  onClick={() => update({ status: value, page: 1 })}
                >
                  {label} <span>{statusCounts[value]}</span>
                </button>
              ))}
            </div>
            {formatsPlayed.length > 1 && (
              <span className="tk-lb-period tk-archive-format">
                <select
                  aria-label="Filter by format"
                  value={format}
                  onChange={(e) => update({ format: e.target.value, page: 1 })}
                >
                  <option value={ALL_FORMATS}>All formats</option>
                  {formatsPlayed.map(([key, label]) => (
                    <option key={key} value={key}>
                      {label} ({formatCounts.get(key) ?? 0})
                    </option>
                  ))}
                </select>
              </span>
            )}
          </div>
          <div className="tk-archive-search">
            <input
              type="search"
              aria-label="Search past events"
              placeholder="Search by event, location, champion or player"
              value={query}
              onChange={(e) => update({ q: e.target.value, page: 1 })}
            />
            <div className="tk-archive-count">
              {filtered.length === 0
                ? 'No matches'
                : `${start + 1}–${start + visible.length} of ${filtered.length}`}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="tk-empty tk-empty--spaced">
              No {status === 'all' ? 'past' : status}
              {format !== ALL_FORMATS && ` ${FORMAT_LABELS[format]}`} events
              {query ? ` match “${query}”.` : '.'}
            </div>
          ) : (
            <div className="tk-archive-list">
              {visible.map(({ ev, champion, format: fmt }) => (
                <Link
                  className="tk-archive-item"
                  key={ev.id}
                  to={`/event/${ev.slug}`}
                >
                  <div className="tk-archive-name">{ev.name}</div>
                  <div className="tk-archive-meta">
                    {FORMAT_LABELS[fmt]} · {ev.state.players.length} players ·{' '}
                    {champion} ·{' '}
                    {new Date(ev.created_at).toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    })}
                  </div>
                </Link>
              ))}
            </div>
          )}

          {pageCount > 1 && (
            <nav className="tk-pager" aria-label="Pagination">
              <button
                type="button"
                className="tk-btn ghost"
                disabled={page <= 1}
                onClick={() => goTo(page - 1)}
              >
                ‹ Newer
              </button>
              <span className="tk-pager-label">
                Page {page} of {pageCount}
              </span>
              <button
                type="button"
                className="tk-btn ghost"
                disabled={page >= pageCount}
                onClick={() => goTo(page + 1)}
              >
                Older ›
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
