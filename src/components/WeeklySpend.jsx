import { useRef, useState } from 'react';
import { MONTHS, byItemOf, sorted, weeklyPicked, weeklySpend } from '../lib/budget';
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
  const [sheet, setSheet] = useState(null); // { week, person } while the week pop-up is open
  // Open a week: on the person whose bar was tapped, else the first who spent.
  const openWeek = (wi, e) => {
    const tapped = e?.target?.closest?.('[data-person]')?.dataset.person;
    const first = people.findIndex((p) => p.perWeek[wi] > 0);
    setSheet({ week: wi, person: tapped != null ? Number(tapped) : Math.max(0, first) });
  };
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
              <button key={w.start} className={`wk-group ${wi === current ? 'current' : ''} ${sheet?.week === wi ? 'picked' : ''}`} onClick={(e) => openWeek(wi, e)} aria-label={`${w.label} ${month}: ${people.map((p) => `${p.name} ${formatMoney(p.perWeek[wi], currency)}`).join(', ')}`}>
                <span className="wk-bars-row">
                  {people.map((p, i) => (
                    <span key={p.id} className="wk-bar-col" data-person={i}>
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
                <tr key={w.start} className={wi === current ? 'current' : ''} onClick={() => openWeek(wi)}>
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
          {total === 0 && <p className="muted small">Log a spend and each week appears here.</p>}
          {shared && <p className="muted small">A group paid by more than one person is counted for each of them.</p>}
        </>
      )}
      {sheet && (
        <WeekSheet
          weeks={weeks}
          people={people}
          month={month}
          currency={currency}
          tabName={(t) => period?.tabs?.[t]?.name || 'Untitled'}
          at={sheet}
          onMove={setSheet}
          onClose={() => setSheet(null)}
        />
      )}
      {choosing && <WeeklyPickSheet ledgerId={ledgerId} period={period} picks={picks} onClose={() => setChoosing(false)} />}
    </section>
  );
}

// One week, one person at a time: a bar per budget / bill, then what was spent.
// Swipe left / right (or ‹ ›) for the next person; the footer moves between weeks.
function WeekSheet({ weeks, people, month, currency, tabName, at, onMove, onClose }) {
  const { week, person } = at;
  const p = people[person];
  const color = COLORS[person % COLORS.length];
  const groups = byItemOf(p.entries[week], tabName);
  const top = Math.max(1, ...groups.map((g) => g.amount));
  const [slide, setSlide] = useState('');
  const start = useRef(null);
  const notes = useRef({});
  const go = (dir) => {
    if (people.length < 2) return;
    setSlide(dir > 0 ? 'from-right' : 'from-left');
    onMove({ week, person: (person + dir + people.length) % people.length });
  };
  const down = (x, y) => (start.current = { x, y });
  const up = (x, y) => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    const dx = x - s.x;
    const dy = y - s.y;
    if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  };
  const show = (k) => {
    const el = notes.current[k];
    if (!el) return;
    el.open = true;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const w = weeks[week];

  return (
    <Modal title={`Week ${w.label} ${month}`} onClose={onClose}>
      <div
        className="sheet week-sheet"
        onTouchStart={(e) => down(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchEnd={(e) => up(e.changedTouches[0].clientX, e.changedTouches[0].clientY)}
        onPointerDown={(e) => e.pointerType === 'mouse' && down(e.clientX, e.clientY)}
        onPointerUp={(e) => e.pointerType === 'mouse' && up(e.clientX, e.clientY)}
      >
        <div className="ws-person">
          <button className="btn ghost sm" onClick={() => go(-1)} disabled={people.length < 2} aria-label="Previous person">
            ‹
          </button>
          <span className="ws-who">
            <b style={{ color }}>{p.name}</b>
            <span className="muted small">{formatMoney(p.perWeek[week], currency)} this week</span>
            <span className="ws-dots" role="tablist" aria-label="People">
              {people.map((q, i) => (
                <button key={q.id} role="tab" aria-selected={i === person} aria-label={q.name} className={i === person ? 'on' : ''} onClick={() => i !== person && (setSlide(i > person ? 'from-right' : 'from-left'), onMove({ week, person: i }))} />
              ))}
            </span>
          </span>
          <button className="btn ghost sm" onClick={() => go(1)} disabled={people.length < 2} aria-label="Next person">
            ›
          </button>
        </div>

        <div key={`${week}:${person}`} className={`ws-body ${slide}`}>
          {groups.length === 0 ? (
            <p className="muted ws-empty">Nothing spent by {p.name} this week.</p>
          ) : (
            <>
              <div className="ws-bars" role="img" aria-label={`${p.name}'s spending by budget`}>
                {groups.map((g, gi) => (
                  <button key={`${g.tabId}:${g.itemId}`} className="ws-bar" onClick={() => show(`${g.tabId}:${g.itemId}`)}>
                    <span className="ws-bar-name">
                      {g.label} <span className="muted small">· {g.entries.length}</span>
                    </span>
                    <span className="ws-track">
                      <i style={{ width: `${Math.max(3, (g.amount / top) * 100)}%`, background: color, opacity: Math.max(0.35, 1 - gi * 0.15) }} />
                    </span>
                    <b>{formatMoney(g.amount, currency)}</b>
                  </button>
                ))}
              </div>
              <div className="ws-notes">
                {groups.map((g) => {
                  const k = `${g.tabId}:${g.itemId}`;
                  return (
                    <details key={k} className="ws-note" open ref={(el) => (notes.current[k] = el)}>
                      <summary>
                        <span>{g.label}</span>
                        <b>{formatMoney(g.amount, currency)}</b>
                      </summary>
                      {g.entries.map((e, k2) => (
                        <div key={k2} className="wk-entry">
                          <span className="muted small">{day(e.date)}</span>
                          <span>
                            {e.name}
                            {e.category && <span className="ws-tag">{e.category}</span>}
                          </span>
                          <span>{formatMoney(e.amount, currency)}</span>
                        </div>
                      ))}
                    </details>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="ws-weeks">
          <button className="btn ghost sm" disabled={week === 0} onClick={() => (setSlide(''), onMove({ week: week - 1, person }))}>
            ‹ {week > 0 ? weeks[week - 1].label : ''}
          </button>
          <span className="muted small">{people.length > 1 ? 'Swipe for the next person' : ''}</span>
          <button className="btn ghost sm" disabled={week === weeks.length - 1} onClick={() => (setSlide(''), onMove({ week: week + 1, person }))}>
            {week < weeks.length - 1 ? weeks[week + 1].label : ''} ›
          </button>
        </div>
      </div>
    </Modal>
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
