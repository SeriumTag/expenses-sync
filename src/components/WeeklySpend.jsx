import { useState } from 'react';
import { MONTHS, byCategoryOf, sorted, weeklyPicked, weeklySpend } from '../lib/budget';
import { patchPath } from '../lib/db';
import { formatMoney } from '../lib/format';
import Modal from './Modal';

const COLORS = ['var(--accent)', 'var(--lav-ink)', 'var(--swim)', 'var(--grab)', 'var(--peach)'];
const day = (ds) => `${Number(ds.slice(8, 10))} ${MONTHS[Number(ds.slice(5, 7)) - 1]}`;

// Home: what each person spent each week of the month, as bars and a table.
// Which expenses count is ticked in ⚙ Choose (saved for the whole account).
export default function WeeklySpend({ ledgerId, pk, period, spending, settings, currency }) {
  const picks = settings?.weekly?.items || {};
  const [choosing, setChoosing] = useState(false);
  const [openWeek, setOpenWeek] = useState(null);
  const { weeks, people, shared } = weeklySpend(period, pk, spending, picks);
  if (!weeks.length || !people.length) return null;
  const today = new Date().toLocaleDateString('en-CA');
  const current = weeks.findIndex((w) => today >= w.start && today <= w.end);
  const max = Math.max(1, ...people.flatMap((p) => p.perWeek));
  const anyPicked = Object.entries(period?.items || {}).some(([, items]) => Object.entries(items || {}).some(([id, it]) => weeklyPicked(it, id, picks)));
  const total = people.reduce((s, p) => s + p.total, 0);
  const month = MONTHS[Number(pk.slice(5, 7)) - 1];

  return (
    <section className="home-card weekly-card" aria-label="Weekly spend">
      <div className="home-card-head">
        <h2>Weekly spend · {month}</h2>
        <button className="btn ghost sm" onClick={() => setChoosing(true)}>
          ⚙ Choose
        </button>
      </div>
      {!anyPicked ? (
        <p className="muted small">Nothing is ticked yet. Tap ⚙ Choose to pick the expenses to follow.</p>
      ) : (
        <>
          <div className="wk-legend">
            {people.map((p, i) => (
              <span key={p.id}>
                <i style={{ background: COLORS[i % COLORS.length] }} /> {p.name}
              </span>
            ))}
          </div>
          <div className="wk-chart" role="img" aria-label={`Spend per week in ${month}`}>
            {weeks.map((w, wi) => (
              <button key={w.start} className={`wk-group ${wi === current ? 'current' : ''} ${openWeek === wi ? 'picked' : ''}`} onClick={() => setOpenWeek(openWeek === wi ? null : wi)} aria-label={`${w.label} ${month}: ${people.map((p) => `${p.name} ${formatMoney(p.perWeek[wi], currency)}`).join(', ')}`}>
                <span className="wk-bars-row">
                  {people.map((p, i) => (
                    <span key={p.id} className="wk-bar-col">
                      <span className="wk-val">{p.perWeek[wi] > 0 ? Math.round(p.perWeek[wi]) : ''}</span>
                      <i style={{ height: `${p.perWeek[wi] > 0 ? Math.max(4, (p.perWeek[wi] / max) * 100) : 2}%`, background: COLORS[i % COLORS.length], opacity: p.perWeek[wi] > 0 ? 1 : 0.25 }} />
                    </span>
                  ))}
                </span>
                <span className="wk-lbl">{w.label}</span>
              </button>
            ))}
          </div>

          <table className="wk-table">
            <thead>
              <tr>
                <th>Week</th>
                {people.map((p) => (
                  <th key={p.id}>{p.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks.map((w, wi) => (
                <tr key={w.start} className={wi === current ? 'current' : ''} onClick={() => setOpenWeek(openWeek === wi ? null : wi)}>
                  <td>
                    {w.label} {month}
                  </td>
                  {people.map((p) => (
                    <td key={p.id}>{p.perWeek[wi] ? formatMoney(p.perWeek[wi], currency) : '—'}</td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                {people.map((p) => (
                  <td key={p.id}>{formatMoney(p.total, currency)}</td>
                ))}
              </tr>
            </tfoot>
          </table>
          {openWeek !== null && (
            <div className="wk-detail-list">
              <b>
                {weeks[openWeek].label} {month}
              </b>
              {people.map((p, i) =>
                p.entries[openWeek].length ? (
                  <div key={p.id} className="wk-person">
                    <span className="wk-who" style={{ color: COLORS[i % COLORS.length] }}>
                      {p.name} <span className="muted small">· {formatMoney(p.perWeek[openWeek], currency)}</span>
                    </span>
                    {byCategoryOf(p.entries[openWeek]).map((g) => (
                      <details key={g.label} className="wk-cat">
                        <summary>
                          <span className="wk-cat-name">
                            {g.label} <span className="muted small">· {g.entries.length}</span>
                          </span>
                          <span className="wk-cat-bar">
                            <i style={{ width: `${p.perWeek[openWeek] ? (g.amount / p.perWeek[openWeek]) * 100 : 0}%`, background: COLORS[i % COLORS.length] }} />
                          </span>
                          <b>{formatMoney(g.amount, currency)}</b>
                        </summary>
                        {g.entries.map((e, k) => (
                          <div key={k} className="wk-entry">
                            <span className="muted small">{day(e.date)}</span>
                            <span>
                              {e.name}
                              {e.item && e.item !== e.name ? <span className="muted small"> · {e.item}</span> : null}
                            </span>
                            <span>{formatMoney(e.amount, currency)}</span>
                          </div>
                        ))}
                      </details>
                    ))}
                  </div>
                ) : null,
              )}
              {people.every((p) => !p.entries[openWeek].length) && <p className="muted small">Nothing that week.</p>}
            </div>
          )}
          {total === 0 && <p className="muted small">Log a spend and each week appears here.</p>}
          {shared && <p className="muted small">A group paid by more than one person is counted for each of them.</p>}
        </>
      )}
      {choosing && <WeeklyPickSheet ledgerId={ledgerId} period={period} picks={picks} onClose={() => setChoosing(false)} />}
    </section>
  );
}

// Tick which expenses the weekly view follows, group by group.
function WeeklyPickSheet({ ledgerId, period, picks, onClose }) {
  const path = `ledgers/${ledgerId}/settings/weekly/items`;
  const set = (patch) => patchPath(path, patch);
  const people = sorted(period?.people);
  const groups = sorted(period?.tabs).map((t) => ({
    ...t,
    who: people.filter((p) => p.tabs?.[t.id]).map((p) => p.name || 'Unnamed'),
    items: sorted(period?.items?.[t.id]).filter((it) => !it.track),
  }));
  return (
    <Modal title="Weekly spend: what to follow" onClose={onClose}>
      <div className="sheet">
        <p className="muted small">Ticked spending budgets count each spend on its date; ticked bills count on their date. Savings aren’t counted. Your choice is shared with everyone on this account.</p>
        {groups.map((g) =>
          g.items.length ? (
            <section key={g.id} className="sheet-section">
              <div className="sheet-row between">
                <h3>
                  {g.name || 'Untitled'} <span className="muted small">{g.who.length ? `· ${g.who.join(', ')}` : '· nobody pays for this group'}</span>
                </h3>
                <span className="row-gap">
                  <button className="link-btn" onClick={() => set(Object.fromEntries(g.items.map((it) => [it.id, true])))}>
                    All
                  </button>
                  <button className="link-btn" onClick={() => set(Object.fromEntries(g.items.map((it) => [it.id, false])))}>
                    None
                  </button>
                </span>
              </div>
              {g.items.map((it) => (
                <label key={it.id} className="switch-row">
                  <input type="checkbox" checked={weeklyPicked(it, it.id, picks)} onChange={(e) => set({ [it.id]: e.target.checked })} />
                  <span>
                    {it.budget ? '💸' : '🧾'} {it.name || 'Untitled'}
                  </span>
                </label>
              ))}
            </section>
          ) : null,
        )}
        <div className="row-gap end">
          <button className="btn primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}
