import { useRef, useState } from 'react';
import { MONTHS, currentMonthKey, firstSavingMonth, isYearKey, monthIndexOf, monthKey, potBalance, potSince, potSpent, savingsMonths, savingsTotal, withdrawalList, yearOf } from '../lib/budget';
import { confirmTwice } from '../lib/confirm';
import { newKey, patchPath, setPath } from '../lib/db';
import { formatMoney, parseAmount } from '../lib/format';
import LiveInput from './LiveInput';

const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, local time
const monthName = (k) => `${MONTHS[monthIndexOf(k)]} ${yearOf(k)}`;
const dayName = (d) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;

// A savings pot: what's in it, the money that was there before (never an
// expense), withdrawals, and the savings month by month. Each month defaults
// to that month's budget (if there is one) and can be adjusted.
export default function SavingsTracker({ ledgerId, itemId, pk, track, periods, currency, name, username, spending }) {
  const year = yearOf(pk);
  const months = savingsMonths(year, itemId, track?.log, periods);
  const total = savingsTotal(months);
  const trackPath = `ledgers/${ledgerId}/tracks/${itemId}`;
  const [form, setForm] = useState(null); // { amount, date, note } while recording a withdrawal
  const [showHistory, setShowHistory] = useState(false);

  // What's in the pot, and how it got there.
  const upTo = isYearKey(pk) ? `${pk}-12` : pk;
  const now = currentMonthKey();
  const start = track?.start;
  const startAmount = Number(start?.amount) || 0;
  const balance = potBalance(itemId, track, periods, upTo, spending);
  const usedBy = Math.round(potSpent(itemId, periods, spending, potSince(itemId, track, periods, upTo), upTo) * 100) / 100;
  const history = withdrawalList(track);
  const from = potSince(itemId, track, periods, upTo);
  const taken = history.reduce((s, w) => (w.date.slice(0, 7) >= from && w.date.slice(0, 7) <= upTo && w.date <= today() ? s + (Number(w.amount) || 0) : s), 0);
  const saved = balance - startAmount + taken + usedBy;

  // A new start amount applies from the first month with saving, so those
  // months are added on top of it. It can be moved to any of the last 24 months.
  // (Remembered while the box is emptied to type a new amount: it saves as you type.)
  const lastSince = useRef(null);
  if (start?.since) lastSince.current = start.since;
  const since = start?.since || lastSince.current || firstSavingMonth(itemId, track, periods, now) || now;
  const saveStart = (v) => setPath(`${trackPath}/start`, v ? { amount: v, since } : null);
  const sinceChoices = Array.from({ length: 24 }, (_, i) => {
    const d = new Date(Number(now.slice(0, 4)), Number(now.slice(5, 7)) - 1 - i, 1);
    return monthKey(d.getFullYear(), d.getMonth());
  });
  if (!sinceChoices.includes(since)) sinceChoices.push(since);

  function withdraw(e) {
    e.preventDefault();
    const amount = parseAmount(form.amount);
    if (!(amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(form.date)) return;
    patchPath(`${trackPath}/withdrawals/${newKey(`${trackPath}/withdrawals`)}`, { amount, date: form.date, note: form.note.trim() || null, by: username || null, at: Date.now() });
    setForm(null);
    setShowHistory(true);
  }
  function removeWithdrawal(w) {
    if (!confirmTwice(`Remove the ${formatMoney(w.amount, currency)} withdrawal on ${dayName(w.date)}? It will be added back to these savings.`, 'this withdrawal')) return;
    setPath(`${trackPath}/withdrawals/${w.id}`, null);
  }

  return (
    <div className="tracker">
      <div className="tracker-total pot-total">
        <span className="muted small">In this pot</span>
        <b className={balance < 0 ? 'neg' : 'pos'}>{formatMoney(balance, currency)}</b>
      </div>
      <p className="muted small pot-working">
        Start {formatMoney(startAmount, currency)} + saved {formatMoney(saved, currency)} − taken out {formatMoney(taken, currency)}
        {usedBy > 0 ? ` − spent from it ${formatMoney(usedBy, currency)}` : ''}
      </p>

      <div className="pot-capital">
        <label className="pot-start">
          <span>Initial amount</span>
          <LiveInput
            fieldKey={`track:${itemId}:start`}
            inputMode="decimal"
            value={start?.amount ?? null}
            format={(v) => (v === null || v === undefined ? '' : String(v))}
            display={(v) => (v === null || v === undefined ? '' : formatMoney(v, currency))}
            parse={(text) => (text.trim() === '' ? null : parseAmount(text))}
            onSave={saveStart}
            placeholder={formatMoney(0, currency)}
            aria-label={`${name || 'This pot'}: initial amount`}
          />
        </label>
        {start && (
          <label className="pot-start">
            <span>In the pot before</span>
            <select value={since} onChange={(e) => setPath(`${trackPath}/start/since`, e.target.value)} aria-label="Initial amount is from before which month">
              {sinceChoices.map((k) => (
                <option key={k} value={k}>
                  {monthName(k)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <p className="muted small pot-working">
        Doesn’t count as an expense.{start ? ` Savings from ${monthName(since)} onward are added on top.` : ''}
      </p>

      <div className="pot-actions">
        <button className="btn ghost sm" onClick={() => setForm(form ? null : { amount: '', date: today(), note: '' })}>
          {form ? 'Cancel' : '− Withdraw'}
        </button>
        {history.length > 0 && (
          <button className="btn ghost sm" onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory}>
            {showHistory ? '▾' : '▸'} Withdrawals ({history.length})
          </button>
        )}
      </div>
      {form && (
        <form className="withdraw-form" onSubmit={withdraw}>
          <label>
            <span>Amount</span>
            <input autoFocus inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder={formatMoney(0, currency)} aria-label="Amount withdrawn" />
          </label>
          <label>
            <span>Date</span>
            <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} aria-label="Date withdrawn" />
          </label>
          <label className="wide">
            <span>Reason / note</span>
            <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="e.g. Paid the insurance premium" aria-label="Reason for withdrawing" />
          </label>
          {balance > 0 && (
            <button type="button" className="link-btn wide withdraw-all" onClick={() => setForm({ ...form, amount: String(Math.round(balance * 100) / 100) })}>
              Withdraw all ({formatMoney(balance, currency)})
            </button>
          )}
          <button className="btn primary sm" disabled={!(parseAmount(form.amount) > 0) || !form.date}>
            Record withdrawal
          </button>
        </form>
      )}
      {showHistory && history.length > 0 && (
        <ul className="withdraw-list">
          {history.map((w) => (
            <li key={w.id} className={w.date > today() ? 'upcoming' : ''}>
              <span className="w-date">{dayName(w.date)}</span>
              <span className="w-note">
                {w.note || <span className="muted">No note</span>}
                {w.by && <span className="muted small"> · {w.by}</span>}
                {w.date > today() && <span className="muted small"> · upcoming, not taken off yet</span>}
              </span>
              <b className="neg">−{formatMoney(w.amount, currency)}</b>
              <button className="icon-btn" onClick={() => removeWithdrawal(w)} aria-label={`Remove withdrawal on ${dayName(w.date)}`}>
                ✕
              </button>
            </li>
          ))}
          <li className="w-total">
            <span>Total withdrawn</span>
            <b className="neg">−{formatMoney(history.reduce((s, w) => s + (w.date <= today() ? Number(w.amount) || 0 : 0), 0), currency)}</b>
          </li>
        </ul>
      )}

      <div className="tracker-total pot-year">
        <span className="muted small">Saved in {year}</span>
        <b>{formatMoney(total, currency)}</b>
      </div>
      <div className="tracker-grid">
        {months.map((m) => (
          <label key={m.key} className={`tracker-month ${m.logged ? 'logged' : ''} ${m.future ? 'future' : ''}`}
            title={m.future ? 'Not counted until this month comes' : undefined}>
            <span>{m.label}</span>
            <LiveInput
              fieldKey={`track:${itemId}:${m.key}`}
              inputMode="decimal"
              value={m.future ? m.entered : m.value}
              format={(v) => (v === null || v === undefined ? '' : String(v))}
              display={(v) => (v === null || v === undefined ? '' : formatMoney(v, currency))}
              parse={(text) => (text.trim() === '' ? null : parseAmount(text))}
              onSave={(v) => setPath(`${trackPath}/log/${m.key}`, v)}
              placeholder={m.planned ? formatMoney(m.planned, currency) : '—'}
              aria-label={`${name} savings in ${m.label}`}
            />
          </label>
        ))}
      </div>
      <p className="muted small">
        Months fill in from each month’s budget. Type to adjust a month; clear it to go back to the budget. Future months count as $0 until they come.
      </p>
    </div>
  );
}
