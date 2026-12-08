// Budget maths and period (month / year) helpers.
//
// Every budget lives in a period: "2026-09" (a month) or "2026" (a whole year).
// Copying a period keeps item ids, so the same item can be compared across
// periods and its savings tracked over the year.

import { billMonth, countsInMonth } from './cards.js';

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad2 = (n) => String(n).padStart(2, '0');

export const monthKey = (year, monthIndex) => `${year}-${pad2(monthIndex + 1)}`;
export function currentMonthKey() {
  const d = new Date();
  return monthKey(d.getFullYear(), d.getMonth());
}
export const isYearKey = (k) => /^\d{4}$/.test(k);
export const yearOf = (k) => Number(String(k).slice(0, 4));
export const monthIndexOf = (k) => (isYearKey(k) ? null : Number(k.slice(5, 7)) - 1);

export function periodLabel(k) {
  if (!k) return '';
  return isYearKey(k) ? `${k} · Whole year` : `${MONTHS[monthIndexOf(k)]} ${yearOf(k)}`;
}
export const shortPeriodLabel = (k) => (isYearKey(k) ? k : MONTHS[monthIndexOf(k)]);

// The closest earlier period of the same kind (month→month, year→year).
export function previousPeriod(k, existing) {
  return (
    existing
      .filter((x) => isYearKey(x) === isYearKey(k) && x < k)
      .sort()
      .pop() ?? null
  );
}

// ── Recurrence ───────────────────────────────────────────────────────
// item.recur: 'once' (only its month) | 'monthly' (every month until it ends) |
// 'yearly' (same month every year). Missing = monthly, like items always were.
// item.endMonth: last month it appears ('YYYY-MM'); item.pauses: { 'YYYY-MM': true }.
export const RECURS = {
  once: { label: 'One time', short: 'One-time' },
  monthly: { label: 'Every month', short: 'Monthly' },
  yearly: { label: 'Every year', short: 'Yearly' },
};
export const recurOf = (item) => (RECURS[item?.recur] ? item.recur : 'monthly');
export const isPaused = (item, pk) => Boolean(pk && item?.pauses?.[pk]);
export const endedBy = (item, key) => Boolean(item?.endMonth && key > item.endMonth);

// Whether an item in month `fromKey` carries on into a later month `toKey`.
export function continuesInto(item, fromKey, toKey) {
  if (isYearKey(fromKey) || isYearKey(toKey) || toKey <= fromKey || endedBy(item, toKey)) return false;
  const r = recurOf(item);
  if (r === 'monthly') return true;
  if (r === 'yearly') return toKey.slice(5, 7) === fromKey.slice(5, 7);
  return false;
}

// Months a recurring item will appear in, from `fromKey` on (for the pause chips).
export function nextOccurrences(item, fromKey, count = 12) {
  if (isYearKey(fromKey)) return [];
  const r = recurOf(item);
  if (r === 'once') return [];
  const out = [];
  let y = Number(fromKey.slice(0, 4));
  let m = Number(fromKey.slice(5, 7)) - 1;
  while (out.length < count) {
    const key = monthKey(y, m);
    if (endedBy(item, key)) break;
    out.push(key);
    if (r === 'yearly') y += 1;
    else if (++m > 11) (m = 0), (y += 1);
  }
  return out;
}

// What to put aside each month for yearly-recurring bills (amount ÷ 12), from
// any month of the year (each item counted once).
export function yearlyRecurringSetAside(periods, year) {
  const seen = new Map();
  for (const [key, p] of Object.entries(periods || {})) {
    if (isYearKey(key) || !key.startsWith(`${year}-`)) continue;
    for (const items of Object.values(p?.items || {})) {
      for (const [id, it] of Object.entries(items || {})) {
        if (recurOf(it) === 'yearly' && !seen.has(id)) seen.set(id, monthlyOf(it) / 12);
      }
    }
  }
  return [...seen.values()].reduce((a, b) => a + b, 0);
}

// ── Amounts ──────────────────────────────────────────────────────────
// An item (or a part of a merged item) has an amount and how often it's paid.
// Everything is compared and totalled as a monthly equivalent.
export function partMonthly(p) {
  const a = Number(p?.amount) || 0;
  return p?.freq === 'yearly' ? a / 12 : a;
}
export function monthlyOf(item) {
  if (item?.parts) return Object.values(item.parts).reduce((s, p) => s + partMonthly(p), 0);
  return partMonthly(item);
}
export const sumTab = (items) => Object.values(items || {}).reduce((s, i) => s + monthlyOf(i), 0);

// How much of an item is billed yearly, as a monthly amount: what to put
// aside each month so the yearly bills are covered when they come.
export function setAsideOf(item) {
  if (item?.parts) return Object.values(item.parts).reduce((s, p) => s + (p.freq === 'yearly' ? partMonthly(p) : 0), 0);
  return item?.freq === 'yearly' ? partMonthly(item) : 0;
}
export const setAsideTab = (items) => Object.values(items || {}).reduce((s, i) => s + setAsideOf(i), 0);

export const FREQS = {
  monthly: { label: 'Monthly', short: '/mo', tiny: 'Mo' },
  yearly: { label: 'Yearly', short: '/yr', tiny: 'Yr' },
};
// Amount of `monthly` expressed in the chosen view.
export const inView = (monthly, view) => (view === 'yearly' ? monthly * 12 : monthly);

export const sorted = (obj) =>
  Object.entries(obj || {})
    .map(([id, v]) => ({ id, ...v }))
    .sort((a, b) => (a.order || 0) - (b.order || 0));

// ── Categories ───────────────────────────────────────────────────────
export const normCat = (name) => (name || '').trim().toLowerCase();
// Firebase keys can't contain . # $ [ ] /
export const catKey = (name) => normCat(name).replace(/[.#$[\]/]/g, '_') || '_';

// An item can have several categories, typed "Insurance, Kids".
export function splitCats(value) {
  const seen = new Set();
  const out = [];
  for (const raw of String(value || '').split(',')) {
    const c = raw.trim();
    if (!c || seen.has(c.toLowerCase())) continue;
    seen.add(c.toLowerCase());
    out.push(c);
  }
  return out;
}

// A part of a combined item gets the head item's categories (e.g. Car) plus any
// extra ones of its own.
export const partCats = (part, parent) => splitCats([parent?.category, part?.category].filter(Boolean).join(','));

export function itemCats(item) {
  if (!item?.parts) return splitCats(item?.category);
  return splitCats(Object.values(item.parts).flatMap((p) => partCats(p, item)).join(','));
}

// What a merged item shows as its category: the shared one, or "Mixed".
export function groupCatLabel(item) {
  const cats = itemCats(item);
  return cats.length === 0 ? '' : cats.length === 1 ? cats[0] : 'Mixed';
}

// The things categories are about: every plain item, and every part of a
// merged item on its own. [{ id, item, parentId, cats }]
export function leaves(items) {
  const out = [];
  for (const it of sorted(items)) {
    if (it.parts) {
      for (const p of sorted(it.parts)) out.push({ id: p.id, item: p, parentId: it.id, parentName: it.name, cats: partCats(p, it) });
    } else out.push({ id: it.id, item: it, parentId: null, cats: splitCats(it.category) });
  }
  return out;
}

// All categories used in a period: [{ key, label, count, spendCount, total }]
// (total in `view`). Counts the Category box on items and parts, and the
// categories typed on spends (e.g. Food → Rice), unless the spend's own budget
// already has that category (then its budget amount is counted, not twice).
export function categoriesIn(period, view = 'monthly', ctx) {
  const map = new Map();
  const entry = (label) => {
    const key = catKey(label);
    if (!map.has(key)) map.set(key, { key, label, count: 0, spendCount: 0, total: 0 });
    return map.get(key);
  };
  for (const items of Object.values(period?.items || {})) {
    for (const leaf of leaves(items)) {
      for (const label of leaf.cats) {
        const c = entry(label);
        c.count += 1;
        c.total += amountInView(leaf.item, leaf.id, view, ctx);
      }
    }
  }
  if (ctx?.pk) {
    for (const sp of periodSpends(period, ctx.spending, spendKeyFor(ctx.pk, view), ctx.cards)) {
      for (const label of splitCats(sp.category)) {
        if (sp.budgetCats.some((c) => catKey(c) === catKey(label))) continue;
        const c = entry(label);
        c.spendCount += 1;
        c.total += Number(sp.amount) || 0;
      }
    }
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

// Which spends a view covers: the month shown, or its whole year in the yearly view.
export const spendKeyFor = (pk, view) => (view === 'yearly' ? String(pk).slice(0, 4) : pk);

// Every spend logged against the spending budgets of a period, with its budget:
// [{ ...spend, budgetId, budgetName, budgetCats, tabId }]
export function periodSpends(period, spending, key, cards) {
  const out = [];
  for (const [tabId, items] of Object.entries(period?.items || {})) {
    for (const [id, item] of Object.entries(items || {})) {
      if (!item?.budget) continue;
      for (const sp of spendsIn(spending, id, key, cards, item.card)) {
        out.push({ ...sp, budgetId: id, budgetName: item.name || 'Untitled', budgetCats: splitCats(item.category), tabId });
      }
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
}

// The spends with a given category (left out when their own budget already has
// it, as in categoriesIn).
export function spendsInCategory(period, key, spending, spendKey) {
  return periodSpends(period, spending, spendKey).filter(
    (sp) => splitCats(sp.category).some((c) => catKey(c) === key) && !sp.budgetCats.some((c) => catKey(c) === key),
  );
}

// Everything in a period with a given category, parts of merged items listed
// individually: [{ tabId, tabName, id, item, parentId, parentName }]
export function itemsInCategory(period, key) {
  const out = [];
  for (const tab of sorted(period?.tabs)) {
    for (const leaf of leaves(period?.items?.[tab.id])) {
      if (leaf.cats.some((c) => catKey(c) === key)) out.push({ tabId: tab.id, tabName: tab.name, ...leaf });
    }
  }
  return out;
}

// Per-tab breakdown by category, biggest first (totals in `view`). An item
// with two categories counts toward both.
export function byCategory(items, view = 'monthly', ctx) {
  const groups = new Map();
  for (const leaf of leaves(items)) {
    for (const label of leaf.cats.length ? leaf.cats : ['Uncategorised']) {
      const key = label.toLowerCase();
      const g = groups.get(key) || { label, total: 0, count: 0 };
      g.total += amountInView(leaf.item, leaf.id, view, ctx);
      g.count += 1;
      groups.set(key, g);
    }
  }
  return [...groups.values()].sort((a, b) => b.total - a.total);
}

// ── Comparing with the previous period ──────────────────────────────
export function findItem(period, itemId) {
  for (const [tabId, items] of Object.entries(period?.items || {})) {
    if (items?.[itemId]) return { tabId, item: items[itemId] };
  }
  return null;
}

// null = nothing to compare against; { isNew } or { diff } (monthly) otherwise.
export function compareItem(item, itemId, prevPeriod) {
  if (!prevPeriod) return null;
  const before = findItem(prevPeriod, itemId);
  if (!before) return { isNew: true };
  const diff = Math.round((monthlyOf(item) - monthlyOf(before.item)) * 100) / 100;
  return diff ? { diff } : null;
}

// ── Savings tracking ────────────────────────────────────────────────
// A tracked item's log is kept per month ("2026-02": 150). Months without an
// entry fall back to that month's budget, if there is one.
// Months that haven't come yet count as nothing saved — even if an amount is
// budgeted or typed in — until the month arrives. `entered` keeps what was typed.
export function savingsMonths(year, itemId, log, periods) {
  const thisMonth = new Date().toLocaleDateString('en-CA').slice(0, 7);
  return MONTHS.map((label, i) => {
    const key = monthKey(year, i);
    const logged = log?.[key];
    const hasLog = logged !== undefined && logged !== null;
    const fromBudget = periods?.[key] ? findItem(periods[key], itemId) : null;
    const future = key > thisMonth;
    const value = future ? null : hasLog ? logged : fromBudget ? Math.round(monthlyOf(fromBudget.item) * 100) / 100 : null;
    return { key, label, value, future, logged: hasLog, entered: hasLog ? logged : null, planned: fromBudget ? monthlyOf(fromBudget.item) : null };
  });
}
export const savingsTotal = (months) => months.reduce((s, m) => s + (Number(m.value) || 0), 0);

// The first month anything was saved in a pot (typed in, or a savings item that month).
export function firstSavingMonth(itemId, track, periods, upTo) {
  const keys = Object.entries(track?.log || {}).filter(([, v]) => v !== null && v !== undefined).map(([k]) => k);
  for (const [k, p] of Object.entries(periods || {})) if (!isYearKey(k) && findItem(p, itemId)?.item.track) keys.push(k);
  return keys.filter((k) => k <= upTo).sort()[0] || null;
}
export const potSince = (itemId, track, periods, upTo) => track?.start?.since || firstSavingMonth(itemId, track, periods, upTo) || `${upTo.slice(0, 4)}-01`;

// Pots with money still in them that aren't an item in month `pk` (a one-time
// saving from before, a pot that ended…): shown until the money is withdrawn.
// track.closed = the month it was deleted / removed from the list. Only the
// balance carries on — nothing here counts as an expense.
// [{ id, item, tabId, fromKey, balance }]
export function heldPots(periods, tracks, pk, spending) {
  if (!pk || isYearKey(pk)) return [];
  const last = new Map();
  for (const k of Object.keys(periods || {}).filter((x) => !isYearKey(x) && x < pk).sort()) {
    for (const [tabId, items] of Object.entries(periods[k]?.items || {})) {
      for (const [id, item] of Object.entries(items || {})) last.set(id, { id, item, tabId, fromKey: k });
    }
  }
  const out = [];
  for (const p of last.values()) {
    if (!p.item?.track || findItem(periods[pk], p.id)) continue;
    const track = tracks?.[p.id];
    if (track?.closed && track.closed <= pk && track.closed > p.fromKey) continue;
    const balance = Math.round(potBalance(p.id, track, periods, pk, spending) * 100) / 100;
    if (balance > 0) out.push({ ...p, balance });
  }
  return out.sort((a, b) => String(a.item.name || '').localeCompare(String(b.item.name || '')));
}

// What's in a pot up to and including month `upTo`: the starting amount the
// user already had (track.start = { amount, since: "YYYY-MM" }) plus every
// month saved from `since` onward. Without a start, it's everything saved since
// the pot's first month, so the money stays until it's withdrawn.
// Withdrawals from the pot count against it too (from `since`, up to `upTo`).
// Spends on budgets that use a pot's money (pool = the pot, poolMode 'balance'),
// by their own date, from month `since` to `upTo`, up to today.
export function potSpent(potId, periods, spending, since, upTo) {
  if (!spending) return 0;
  const ids = new Set();
  for (const [k, p] of Object.entries(periods || {})) {
    if (isYearKey(k) || k > upTo) continue;
    for (const items of Object.values(p?.items || {})) for (const [id, it] of Object.entries(items || {})) if (it?.pool === potId && it.poolMode === 'balance') ids.add(id);
  }
  const today = new Date().toLocaleDateString('en-CA');
  let sum = 0;
  for (const id of ids) for (const s of Object.values(spending[id] || {})) {
    const m = String(s?.date || '').slice(0, 7);
    if (m >= since && m <= upTo && s.date <= today) sum += Number(s.amount) || 0;
  }
  return sum;
}
export function potBalance(itemId, track, periods, upTo, spending) {
  const start = track?.start;
  const since = potSince(itemId, track, periods, upTo);
  let total = Number(start?.amount) || 0;
  for (let y = Number(since.slice(0, 4)); y <= Number(upTo.slice(0, 4)); y++) {
    total += savingsTotal(savingsMonths(y, itemId, track?.log, periods).filter((m) => m.key >= since && m.key <= upTo));
  }
  const today = new Date().toLocaleDateString('en-CA');
  for (const w of withdrawalList(track)) {
    const month = w.date.slice(0, 7);
    if (month >= since && month <= upTo && w.date <= today) total -= Number(w.amount) || 0;
  }
  return total - potSpent(itemId, periods, spending, since, upTo);
}

// Money taken out of a pot: track.withdrawals = { id: { amount, date: "YYYY-MM-DD", note, by, at } }.
// Newest first.
export function withdrawalList(track) {
  return Object.entries(track?.withdrawals || {})
    .map(([id, w]) => ({ id, ...w, date: w.date || '' }))
    .filter((w) => w.date)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
}

// Total withdrawn in each month of `year` ("YYYY-MM" → amount), up to today.
export function withdrawnByMonth(track, year) {
  const out = {};
  const today = new Date().toLocaleDateString('en-CA');
  for (const w of withdrawalList(track)) {
    if (w.date.startsWith(`${year}-`) && w.date <= today) out[w.date.slice(0, 7)] = (out[w.date.slice(0, 7)] || 0) + (Number(w.amount) || 0);
  }
  return out;
}

// ── Amounts in the chosen view ──────────────────────────────────────
// ctx = { year, tracks, periods }. In the yearly view a savings-tracked item
// counts what was actually put in month by month that year, not monthly × 12.
export function yearlyOf(item, id, ctx) {
  if (item?.track && ctx) return savingsTotal(savingsMonths(ctx.year, id, ctx.tracks?.[id]?.log, ctx.periods));
  // A one-time or once-a-year payment happens once in a year, not 12 times.
  if (recurOf(item) !== 'monthly') return monthlyOf(item);
  return monthlyOf(item) * 12;
}
// A paused item counts nothing in that month. An item whose budget comes from
// another item's amount (item.pool, e.g. Family Meals from Allowances) counts
// nothing either: that other item is already counted. A bill paid by credit
// card counts in the month its card bill comes (see carriedIn).
export const amountInView = (item, id, view, ctx) =>
  isPaused(item, ctx?.pk) || item?.pool || billedLater(item, view, ctx)
    ? 0
    : spentMode(item)
      ? spentInView(id, view, ctx, item)
      : view === 'yearly'
        ? yearlyOf(item, id, ctx)
        : monthlyOf(item);
export const tabInView = (items, view, ctx) =>
  Object.entries(items || {}).reduce((s, [id, item]) => s + amountInView(item, id, view, ctx), 0);

// ── Credit-card bills ───────────────────────────────────────────────
// The date a bill falls on in month `key` (its own day of the month).
const billDateIn = (item, key) => `${key}-${/^\d{4}-\d{2}-\d{2}$/.test(item?.date || '') ? item.date.slice(8, 10) : '01'}`;
// The month (YYYY-MM) a card-paid bill in period `key` is actually paid in.
export function cardBillMonth(item, key, cards) {
  const card = item?.card ? cards?.[item.card] : null;
  return card && !isYearKey(key) ? billMonth(billDateIn(item, key), card) : null;
}
// In the monthly view a bill on a card counts when its card bill comes, so it
// counts nothing in its own month if that bill comes later.
// ("No fixed budget" items count their spends, and each spend already lands
// in its card bill's month, so they're never moved as a whole.)
function billedLater(item, view, ctx) {
  if (view !== 'monthly' || !ctx?.pk || isYearKey(ctx.pk) || spentMode(item)) return false;
  const bm = cardBillMonth(item, ctx.pk, ctx.cards);
  return Boolean(bm && bm !== ctx.pk);
}
const prevMonthKey = (key) => {
  const d = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 2, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
};
// Last month's card-paid bills in a group whose card bill comes this month:
// [{ id, item, amount, fromKey }]
export function carriedIn(periods, pk, tabId, ctx) {
  if (!pk || isYearKey(pk) || !ctx?.cards) return [];
  const from = prevMonthKey(pk);
  const out = [];
  const here = periods?.[pk]?.items?.[tabId] || {};
  for (const [id, item] of Object.entries(periods?.[from]?.items?.[tabId] || {})) {
    if (!item?.card || item.pool || isPaused(item, from)) continue;
    if (spentMode(item)) {
      // A spends-only budget that isn't in this month (e.g. one-time): its
      // spends whose card bill comes this month. (If it is here, its own copy counts them.)
      if (here[id]) continue;
      const spends = spendsIn(ctx.spending, id, pk, ctx.cards, item.card).filter((s) => s.card !== 'cash' && ctx.cards[s.card || item.card]);
      const amount = Math.round(sumSpends(spends) * 100) / 100;
      if (amount > 0) out.push({ id, item, amount, fromKey: from, spends: spends.slice().reverse() });
      continue;
    }
    if (cardBillMonth(item, from, ctx.cards) === pk) out.push({ id, item, amount: monthlyOf(item), fromKey: from });
  }
  return out;
}
// Each card's statement for month `pk`, as the person sees it: everything that
// lands on it this month. Only the 'carried' lines (last month's items) are added
// to this month's totals; 'bill' and 'spends' lines are already in their own rows.
// [{ cardId, card, billDate, total, addedHere, lines: [{ kind, id, tabId, name, amount, count, fromKey }] }]
export function cardBills(periods, pk, tabIds, ctx) {
  if (!pk || isYearKey(pk) || !ctx?.cards) return [];
  const period = periods?.[pk];
  const byCard = new Map();
  const add = (cardId, line) => {
    const card = ctx.cards[cardId];
    if (!card || !(line.amount > 0)) return;
    if (!byCard.has(cardId)) {
      const day = String(Math.min(28, Math.max(1, Number(card.day) || 1))).padStart(2, '0');
      byCard.set(cardId, { cardId, card, billDate: `${pk}-${day}`, total: 0, addedHere: 0, lines: [] });
    }
    const b = byCard.get(cardId);
    b.lines.push(line);
    b.total += line.amount;
    if (line.kind === 'carried') b.addedHere += line.amount;
  };
  for (const tabId of tabIds) {
    for (const x of carriedIn(periods, pk, tabId, ctx)) add(x.item.card, { kind: 'carried', id: x.id, tabId, name: x.item.name, amount: x.amount, fromKey: x.fromKey, spends: x.spends || null, count: x.spends?.length });
    for (const [id, item] of Object.entries(period?.items?.[tabId] || {})) {
      if (!item || item.pool || isPaused(item, pk)) continue;
      if (item.budget) {
        // Spends on a card (their own, or the budget's) whose bill comes this month.
        const groups = new Map();
        for (const s of spendsIn(ctx.spending, id, pk, ctx.cards, item.card)) {
          const cid = s.card === 'cash' ? null : s.card || item.card;
          if (!cid || !ctx.cards[cid]) continue;
          const g = groups.get(cid) || { amount: 0, count: 0, spends: [] };
          g.amount += Number(s.amount) || 0;
          g.count += 1;
          g.spends.unshift(s);
          groups.set(cid, g);
        }
        for (const [cid, g] of groups) add(cid, { kind: 'spends', id, tabId, name: item.name, amount: Math.round(g.amount * 100) / 100, count: g.count, spends: g.spends });
        // A fixed budget on a card is a bill of its own amount too (see below).
        if (spentMode(item)) continue;
      }
      if (item.card && !item.budget && cardBillMonth(item, pk, ctx.cards) === pk) add(item.card, { kind: 'bill', id, tabId, name: item.name, amount: monthlyOf(item) });
    }
  }
  return [...byCard.values()]
    .map((b) => ({ ...b, total: Math.round(b.total * 100) / 100, addedHere: Math.round(b.addedHere * 100) / 100 }))
    .sort((a, b) => a.billDate.localeCompare(b.billDate) || String(a.card.name).localeCompare(String(b.card.name)));
}

// A group's total in `view`, with last month's card bills that are paid this month.
export function tabTotal(period, tabId, view, ctx) {
  const own = tabInView(period?.items?.[tabId], view, ctx);
  if (view !== 'monthly') return own;
  return own + carriedIn(ctx?.periods, ctx?.pk, tabId, ctx).reduce((s, x) => s + x.amount, 0);
}

// ── Automatic amounts ───────────────────────────────────────────────
// item.auto = { total }: what's left of a set total after every other item in
// its group, e.g. Allowances = $1,800 − everything else in Combined.
export function autoAmount(items, id) {
  const item = items?.[id];
  const total = Number(item?.auto?.total) || 0;
  const others = Object.entries(items || {}).reduce((s, [oid, it]) => (oid === id || it?.pool ? s : s + monthlyOf(it)), 0);
  // (a part's own automatic amount is handled by autoPartAmount)
  return Math.max(0, Math.round((total - others) * 100) / 100);
}

// ── Salary ──────────────────────────────────────────────────────────
// A person's other incomes besides the main salary, e.g. Grab $1,200/mo:
// person.incomes = { id: { name, amount, order } }, stored monthly.
export const monthlyIncome = (person) =>
  (Number(person?.salary) || 0) + Object.values(person?.incomes || {}).reduce((s, x) => s + (Number(x.amount) || 0), 0);

// Salary (all incomes), spending and what's left, all in `view` (stored monthly).
export function afterExpenses(person, period, view = 'monthly', ctx) {
  const salary = inView(monthlyIncome(person), view);
  const spent = Object.keys(person?.tabs || {}).reduce((s, tabId) => s + tabTotal(period, tabId, view, ctx), 0);
  return { salary, spent, left: salary - spent };
}

// ── Spending budgets ────────────────────────────────────────────────
// An item ticked "Track spending" (item.budget) is an allowance, e.g. Food
// $300/mo, that day-to-day spends are logged against. Spends are kept per item
// across months: ledgers/{lid}/spending/{itemId}/{id} = { date, note, amount, by, at },
// and each month (or year) only counts its own dates.
// A spend put on a credit card counts in the month its card bill comes (cards).
// defaultCard: the budget item's own "Paid by" card, for spends that didn't pick one
// (a spend saved as card 'cash' was paid in cash on purpose).
export function spendsIn(spending, itemId, pk, cards, defaultCard) {
  const inKey = (s) => {
    const m = countsInMonth(s.date, s.card || defaultCard, cards);
    return Boolean(m) && (isYearKey(pk) ? m.startsWith(`${pk}-`) : m === pk);
  };
  return Object.entries(spending?.[itemId] || {})
    .map(([id, s]) => ({ id, ...s }))
    .filter(inKey)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
}

// "No fixed budget" (item.budgetMode === 'spent'): instead of a planned
// amount, the item counts as whatever was actually spent.
export const spentMode = (item) => Boolean(item?.budget && item.budgetMode === 'spent');
const sumSpends = (list) => list.reduce((s, x) => s + (Number(x.amount) || 0), 0);

// What a "no fixed budget" item counts as in totals: this month's spends
// (monthly view) or the whole year's (yearly view).
function spentInView(itemId, view, ctx, item) {
  const pk = ctx?.pk;
  if (!pk) return 0;
  const yearSpent = sumSpends(spendsIn(ctx.spending, itemId, pk.slice(0, 4), ctx.cards, item?.card));
  if (view === 'yearly') return yearSpent;
  return isYearKey(pk) ? yearSpent / 12 : sumSpends(spendsIn(ctx.spending, itemId, pk, ctx.cards, item?.card));
}

// An item, or a part inside a combined item, by id: { tabId, item, parent }.
export function findAny(period, id) {
  const top = findItem(period, id);
  if (top) return top;
  for (const [tabId, items] of Object.entries(period?.items || {})) {
    for (const parent of Object.values(items || {})) if (parent?.parts?.[id]) return { tabId, item: parent.parts[id], parent };
  }
  return null;
}
// A part with parts.auto = { total }: the total minus the other parts of its
// combined item (e.g. Combined → Allowances = $1,800 − the other parts).
export function autoPartAmount(parts, pid) {
  const total = Number(parts?.[pid]?.auto?.total) || 0;
  const others = Object.entries(parts || {}).reduce((s, [id, p]) => (id === pid ? s : s + partMonthly(p)), 0);
  return Math.max(0, Math.round((total - others) * 100) / 100);
}

// Items sharing one budget (item.pool = the item, or part, whose amount is the budget).
export function poolOf(period, poolId) {
  const source = findAny(period, poolId);
  const members = [];
  for (const [tabId, items] of Object.entries(period?.items || {})) for (const [id, it] of Object.entries(items || {})) if (it?.pool === poolId) members.push({ id, tabId, item: it });
  return { source, members };
}

// Budget, spent and left for an item in period `pk` (a whole year counts 12 months).
// ctx (optional) = { period, cards }: card spends count in their bill's month,
// and items sharing a pool show the pool's budget and everything spent from it.
export function budgetStatus(item, itemId, spending, pk, ctx) {
  const cards = ctx?.cards;
  const spends = spendsIn(spending, itemId, pk, cards, item?.card);
  const spent = sumSpends(spends);
  // What was keyed in this month by its own date (a card spend may count on a
  // later bill), plus earlier card spends on this month's bill — for the list.
  const keyed = spendsIn(spending, itemId, pk);
  const seen = new Set(keyed.map((s) => s.id));
  const logged = [...keyed, ...spends.filter((s) => !seen.has(s.id))].sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
  const laterIds = new Set(spends.map((s) => s.id));
  const onLaterBills = Math.round(sumSpends(keyed.filter((s) => !laterIds.has(s.id))) * 100) / 100;
  const extra = { logged, onLaterBills };
  if (item?.pool && ctx?.period) {
    const { source, members } = poolOf(ctx.period, item.pool);
    // Budget from the money in a savings pot: what's left is the pot itself.
    if (source?.item?.track && item.poolMode === 'balance') {
      const upTo = isYearKey(pk) ? `${pk}-12` : pk;
      const left = Math.round(potBalance(item.pool, ctx.tracks?.[item.pool], ctx.periods, upTo, spending) * 100) / 100;
      const potSpends = members.filter((m) => m.item.poolMode === 'balance').reduce((s, m) => s + sumSpends(spendsIn(spending, m.id, pk)), 0);
      return { ...extra, budget: left + potSpends, spent: potSpends, left, spends, ownSpent: spent, pool: { name: source.item.name || 'the pot', tabId: source.tabId, count: members.length, fromPot: true } };
    }
    const budget = source && !isPaused(source.parent || source.item, pk) ? monthlyOf(source.item) * (isYearKey(pk) ? 12 : 1) : 0;
    const poolSpent = members.reduce((s, m) => s + sumSpends(spendsIn(spending, m.id, pk, cards, m.item.card)), 0);
    return { ...extra, budget, spent: poolSpent, left: budget - poolSpent, spends, ownSpent: spent, pool: { name: source?.item?.name || 'the shared budget', tabId: source?.tabId, count: members.length } };
  }
  if (spentMode(item)) return { ...extra, budget: spent, spent, left: 0, spends, noBudget: true };
  const budget = isPaused(item, pk) ? 0 : monthlyOf(item) * (isYearKey(pk) ? 12 : 1);
  return { ...extra, budget, spent, left: budget - spent, spends };
}

// ── Categories on spends ────────────────────────────────────────────
// Totals per category for a list of spends (a spend with two categories
// counts toward both), biggest first. Spends without one are left out.
export function spendCategoryTotals(spends) {
  const map = new Map();
  for (const s of spends || []) {
    for (const c of splitCats(s.category)) {
      const key = c.toLowerCase();
      const g = map.get(key) || { label: c, total: 0, count: 0 };
      g.total += Number(s.amount) || 0;
      g.count += 1;
      map.set(key, g);
    }
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

// Every category used on any spend, for suggestions while typing.
export function allSpendCategories(spending) {
  const seen = new Map();
  for (const spends of Object.values(spending || {})) {
    for (const s of Object.values(spends || {})) for (const c of splitCats(s.category)) seen.set(c.toLowerCase(), c);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

// ── Home stat tiles ─────────────────────────────────────────────────
// From the spends logged against the given budgets in period `pk`:
// today's and this week's total (Mon–today; only when `pk` includes today),
// how many purchases, the biggest one, and an average per day so far.
export function spendStats(spending, budgetIds, pk, today = new Date().toLocaleDateString('en-CA')) {
  const all = budgetIds.flatMap((id) => spendsIn(spending, id, pk));
  const total = all.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const inPeriod = isYearKey(pk) ? today.startsWith(`${pk}-`) : today.startsWith(pk);
  const d = new Date(`${today}T00:00:00`);
  const monday = new Date(d);
  monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const mondayKey = monday.toLocaleDateString('en-CA');
  const sum = (list) => list.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const biggest = all.reduce((b, x) => (!b || (Number(x.amount) || 0) > (Number(b.amount) || 0) ? x : b), null);
  // Days so far: up to today in the current period, otherwise the whole period.
  let days;
  if (isYearKey(pk)) {
    const start = new Date(`${pk}-01-01T00:00:00`);
    const end = inPeriod ? d : new Date(`${pk}-12-31T00:00:00`);
    days = Math.round((end - start) / 86400000) + 1;
  } else {
    days = inPeriod ? d.getDate() : new Date(Number(pk.slice(0, 4)), Number(pk.slice(5, 7)), 0).getDate();
  }
  return {
    total,
    count: all.length,
    today: inPeriod ? sum(all.filter((x) => x.date === today)) : null,
    week: inPeriod ? sum(all.filter((x) => x.date >= mondayKey && x.date <= today)) : null,
    biggest,
    perDay: days > 0 ? total / days : 0,
    inPeriod,
  };
}

// Every budget ("Track spending") item in the period being shown.
export function budgetItems(period, tabs) {
  return tabs.flatMap((t) =>
    sorted(period?.items?.[t.id])
      .filter((item) => item.budget)
      .map((item) => ({ id: item.id, item, tabId: t.id, tabName: t.name })),
  );
}

// Every savings pot ("Track as savings pot") item in the period being shown.
export function trackedItems(period, tabs) {
  return tabs.flatMap((t) =>
    sorted(period?.items?.[t.id])
      .filter((item) => item.track)
      .map((item) => ({ id: item.id, item, tabId: t.id, tabName: t.name })),
  );
}

// ── Weekly spend per person (Home) ──────────────────────────────────
// Monday–Sunday weeks, cut to the month: [{ start, end, label }]
export function weeksInMonth(pk) {
  if (!pk || isYearKey(pk)) return [];
  const y = Number(pk.slice(0, 4));
  const m = Number(pk.slice(5, 7)) - 1;
  const last = new Date(y, m + 1, 0).getDate();
  const out = [];
  let d = 1;
  while (d <= last) {
    const dow = (new Date(y, m, d).getDay() + 6) % 7; // Monday = 0
    const end = Math.min(last, d + (6 - dow));
    out.push({ start: `${pk}-${pad2(d)}`, end: `${pk}-${pad2(end)}`, label: d === end ? `${d}` : `${d}–${end}` });
    d = end + 1;
  }
  return out;
}
// Is an item counted in the weekly view? picks = { itemId: true|false };
// unset: spending budgets yes, bills no, savings never.
export const weeklyPicked = (item, id, picks) => (item?.track ? false : picks?.[id] ?? Boolean(item?.budget));
// Each person's spending by week of the month, from the ticked items in the
// groups they pay for: spends by their own date, bills on their date.
// { weeks, people: [{ id, name, perWeek, total, entries: [[...]] }], shared }
// A person's entries in one week, one group per budget / bill, biggest first:
// [{ itemId, tabId, label, amount, entries }]. Same names in different groups
// stay apart (label gets " · Group" when `tabName` is given).
export function byItemOf(entries, tabName) {
  const map = new Map();
  for (const e of entries || []) {
    const k = `${e.tabId}:${e.itemId}`;
    if (!map.has(k)) map.set(k, { itemId: e.itemId, tabId: e.tabId, label: e.item || e.name, amount: 0, entries: [] });
    const g = map.get(k);
    g.amount = Math.round((g.amount + e.amount) * 100) / 100;
    g.entries.push(e);
  }
  const out = [...map.values()];
  const names = out.map((g) => g.label.toLowerCase());
  if (tabName) for (const g of out) if (names.filter((n) => n === g.label.toLowerCase()).length > 1) g.label = `${g.label} · ${tabName(g.tabId)}`;
  return out.sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
}
export function weeklySpend(period, pk, spending, picks) {
  const weeks = weeksInMonth(pk);
  const weekOf = (ds) => weeks.findIndex((w) => ds >= w.start && ds <= w.end);
  const payers = {};
  for (const [pid, p] of Object.entries(period?.people || {})) for (const t of Object.keys(p?.tabs || {})) (payers[t] ||= []).push(pid);
  const shared = Object.values(payers).some((l) => l.length > 1);
  const people = sorted(period?.people).map((p) => ({ id: p.id, name: p.name || 'Unnamed', perWeek: weeks.map(() => 0), entries: weeks.map(() => []), total: 0 }));
  const byId = Object.fromEntries(people.map((p) => [p.id, p]));
  const add = (tabId, wi, entry) => {
    if (wi < 0) return;
    for (const pid of payers[tabId] || []) {
      const p = byId[pid];
      if (!p) continue;
      p.perWeek[wi] += entry.amount;
      p.total += entry.amount;
      p.entries[wi].push(entry);
    }
  };
  for (const [tabId, items] of Object.entries(period?.items || {})) {
    for (const [id, item] of Object.entries(items || {})) {
      if (!item || !weeklyPicked(item, id, picks) || isPaused(item, pk)) continue;
      if (item.budget) {
        for (const s of spendsIn(spending, id, pk)) add(tabId, weekOf(s.date), { date: s.date, name: s.note || item.name || 'Spend', item: item.name || '', itemId: id, tabId, category: splitCats(s.category)[0] || '', amount: Number(s.amount) || 0 });
      } else {
        const date = `${pk}-${/^\d{4}-\d{2}-\d{2}$/.test(item.date || '') ? item.date.slice(8, 10) : '01'}`;
        add(tabId, weekOf(date), { date, name: item.name || 'Bill', item: item.name || '', itemId: id, tabId, category: '', amount: Math.round(monthlyOf(item) * 100) / 100 });
      }
    }
  }
  for (const p of people) {
    p.perWeek = p.perWeek.map((v) => Math.round(v * 100) / 100);
    p.total = Math.round(p.total * 100) / 100;
    p.entries.forEach((l) => l.sort((a, b) => a.date.localeCompare(b.date)));
  }
  return { weeks, people, shared };
}
