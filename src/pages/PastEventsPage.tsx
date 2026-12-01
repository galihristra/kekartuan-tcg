import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { computeStandings } from '../engine/tournament';
import { listArchivedEvents } from '../lib/eventStore';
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

type ArchiveRow = {
  ev: ArchivedEventSummary;
  champion: string;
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
  const haystack = [
    ev.name,
    ev.location,
    champion,
    ...ev.state.players.map((p) => p.name),
  ]
    .join('\n')
    .toLowerCase();
  return { ev, champion, haystack };
}

/** The archive index: every finished or cancelled event, newest first. */
export default function PastEventsPage() {
  const [archived, setArchived] = useState<ArchivedEventSummary[] | null>(null);
  // Search and page live in the URL so opening an event and coming back
  // lands on the same page of results.
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const status = parseStatus(params.get('status'));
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

  const statusCounts = useMemo(() => {
    const finished = rows.filter((r) => r.ev.state.eventFinished).length;
    return {
      all: rows.length,
      finished,
      cancelled: rows.length - finished,
    };
  }, [rows]);

  const filtered = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter(
      (r) =>
        (status === 'all' ||
          (status === 'finished') === r.ev.state.eventFinished) &&
        terms.every((t) => r.haystack.includes(t)),
    );
  }, [rows, query, status]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, requestedPage), pageCount);
  const start = (page - 1) * PAGE_SIZE;
  const visible = filtered.slice(start, start + PAGE_SIZE);

  const update = (next: {
    q?: string;
    status?: StatusFilter;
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
        <Link className="tk-btn ghost" to="/">
          Back to events
        </Link>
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
              {query
                ? `No ${status === 'all' ? 'past' : status} events match “${query}”.`
                : `No ${status} events.`}
            </div>
          ) : (
            <div className="tk-archive-list">
              {visible.map(({ ev, champion }) => (
                <Link
                  className="tk-archive-item"
                  key={ev.id}
                  to={`/event/${ev.slug}`}
                >
                  <div className="tk-archive-name">{ev.name}</div>
                  <div className="tk-archive-meta">
                    {ev.state.players.length} players · {champion} ·{' '}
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
