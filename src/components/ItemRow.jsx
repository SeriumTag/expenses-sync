import { FREQS, MONTHS, amountInView, cardBillMonth, findAny, isPaused, isYearKey, monthlyOf, potBalance, recurOf, budgetStatus, spentMode, compareItem, itemCats, inView, partCats, partMonthly, sorted } from '../lib/budget';
import { formatMoney } from '../lib/format';
import { usePresenceCtx } from '../hooks/usePresence';
import { ChangeBadge } from './ChangeBadge';

const FIELDS = ['name', 'category', 'note', 'amount'];

// One line per item, read-only: tap it to open its card and change things
// there (so nothing gets changed by accident). In Edit mode the row can be
// ticked (to copy / combine) and dragged by its grip.
export default function ItemRow(props) {
  const { item, pk, prevPeriod, prevLabel, currency, view, ctx, showCats, groupName } = props;
  const { editing, picked, onPick, onOpen, expanded, onToggle, dragItem, dragHandle } = props;
  const { lockFor, colorFor } = usePresenceCtx();
  const editor = FIELDS.map((f) => lockFor(`${pk}:item:${item.id}:${f}`)).find(Boolean);
  const change = compareItem(item, item.id, prevPeriod);
  const isGroup = Boolean(item.parts);
  const freq = item.freq === 'yearly' ? 'yearly' : 'monthly';
  const shownView = isGroup ? item.view || view : view;
  const noBudget = spentMode(item);
  const status = item.budget && ctx?.pk ? budgetStatus(item, item.id, ctx.spending, ctx.pk, ctx) : null;
  const counted = amountInView(item, item.id, shownView, ctx);
  // Paid from another item's budget, or on a card billed in a later month: show
  // its own figure, greyed, since it isn't counted here.
  const cardBm = shownView === 'monthly' && !noBudget ? cardBillMonth(item, pk, ctx?.cards) : null;
  const billedLater = Boolean(cardBm && cardBm !== pk);
  const poolName = item.pool ? findAny(ctx?.period, item.pool)?.item?.name || 'shared budget' : null;
  const notCounted = Boolean(poolName) || billedLater;
  const amount = poolName && status ? status.ownSpent ?? status.spent : billedLater ? monthlyOf(item) : counted;
  // Every row gets an icon square, like the design's transactions.
  const kind = item.track ? 'savings' : item.budget ? 'budget' : 'bill';
  const icon = { savings: '🐷', budget: '💸', bill: '🧾' }[kind];
  const cats = showCats ? itemCats(item) : [];
  const fileCount = Object.keys(item.files || {}).length;

  // Small second line: the original amount when it's yearly (or monthly in the
  // yearly view), the parts of a combined item, categories.
  const dateLabel = shortDate(item.date, pk);
  // How it repeats, in a few words (monthly is the usual, so it gets no badge).
  const recur = recurOf(item);
  const paused = isPaused(item, pk);
  const badges = [
    recur === 'once' && 'One-time',
    recur === 'yearly' && `Yearly · ${MONTHS[Number(String(item.startMonth || pk).slice(5, 7)) - 1] || ''}`,
    paused && '⏸ Paused',
    item.auto && 'Auto',
    item.link?.cashcard && '🔗 Cash card',
    poolName && `From ${poolName}`,
    item.card && ctx?.cards?.[item.card] && `💳 ${ctx.cards[item.card].name}${cardBm ? ` · ${MONTHS[Number(cardBm.slice(5, 7)) - 1]} bill` : ''}`,
    item.endMonth && recur !== 'once' && `Ends ${MONTHS[Number(item.endMonth.slice(5, 7)) - 1]}${item.endMonth.slice(0, 4) !== String(pk).slice(0, 4) ? ` ${item.endMonth.slice(0, 4)}` : ''}`,
  ].filter(Boolean);
  const native =
    !isGroup && !noBudget && freq !== view ? `${formatMoney(Number(item.amount) || 0, currency)}${freq === 'yearly' ? '/yr' : '/mo'}` : null;

  return (
    <div
      className={`ep2 ${paused ? 'paused' : ''} ${editor ? 'remote' : ''} ${change ? 'changed' : ''} ${picked ? 'picked' : ''} ${editing ? 'editing' : ''}`}
      style={editor ? { '--c': colorFor(editor.user) } : undefined}
      role="button"
      tabIndex={0}
      onClick={editing ? onPick : onOpen}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), editing ? onPick() : onOpen())}
      aria-label={editing ? `Select ${item.name || 'item'}` : `Open ${item.name || 'item'}`}
      {...(dragItem || {})}
    >
      {editing && <input type="checkbox" className="pick" checked={picked} readOnly tabIndex={-1} aria-hidden="true" />}
      <span className={`ep2-ico kind-${kind}`} aria-hidden="true">
        {icon}
      </span>
      <div className="ep2-main">
        <span className="ep2-name">
          <span className={item.name ? '' : 'muted'}>{item.name || 'Untitled'}</span>
          {item.note && (
            <span className="ep2-mark" title={item.note}>
              📝
            </span>
          )}
          {fileCount > 0 && (
            <span className="ep2-mark" title={`${fileCount} attachment(s)`}>
              📎
            </span>
          )}
        </span>
        {(dateLabel || badges.length > 0 || native || isGroup || cats.length > 0 || groupName || editor) && (
          <span className="ep2-sub">
            {editor && <span className="ep2-editing">{editor.user} is editing…</span>}
            {dateLabel && <span className="ep2-date">{dateLabel}</span>}
            {badges.map((b) => (
              <span key={b} className="recur-badge">
                {b}
              </span>
            ))}
            {groupName && <span>{groupName}</span>}
            {isGroup && (
              <button
                className={`parts-link ${expanded ? 'open' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggle();
                }}
                aria-expanded={expanded}
              >
                {Object.keys(item.parts).length} part{Object.keys(item.parts).length === 1 ? '' : 's'} {expanded ? '▾' : '▸'}
              </button>
            )}
            {native && <span>{native}</span>}
            {cats.length > 0 && <span>{cats.join(' · ')}</span>}
          </span>
        )}
      </div>

      <div className="ep2-amt">
        <span className={`ep2-amount ${billedLater ? 'not-counted' : poolName ? 'pooled' : ''}`} title={notCounted ? (poolName ? `Comes out of ${poolName} — not counted again here` : 'Counts in the month the card bill comes') : undefined}>
          <ChangeBadge change={change} prevLabel={prevLabel} currency={currency} view={view} />
          <b>{formatMoney(amount, currency)}</b>
          <span className="per-small">{poolName ? ' spent' : amountSuffix(item, shownView, noBudget)}</span>
        </span>
        {item.track && ctx?.periods && (
          <span className="ep2-left pos">{formatMoney(potBalance(item.id, ctx.tracks?.[item.id], ctx.periods, isYearKey(pk) ? `${pk}-12` : pk, ctx.spending), currency)} in pot</span>
        )}
        {status && (!noBudget || poolName) && (
          <span className={`ep2-left ${status.left < 0 ? 'neg' : 'pos'}`}>
            {status.left < 0 ? `${formatMoney(-status.left, currency)} over` : `${formatMoney(status.left, currency)} left`}
          </span>
        )}
      </div>

      {/* The grip only shows where dragging works (no dragHandle: nothing). */}
      {editing ? (
        dragHandle && (
        <span
          className="grip ep2-grip drag-handle"
          title="Drag to move"
          aria-label={`Drag ${item.name} to move it`}
          onClick={(e) => e.stopPropagation()}
          {...(dragHandle || {})}
        >
          ⠿
        </span>
        )
      ) : (
        <span className="ep2-chev" aria-hidden="true">
          ›
        </span>
      )}

      {isGroup && expanded && (
        <ul className="ep-parts">
          {sorted(item.parts).map((p) => (
            <li key={p.id}>
              <span className="ep-part-name">
                {p.name || 'Untitled'}
                {showCats &&
                  partCats(p, item).map((c) => (
                    <span key={c} className="cat-chip tiny">
                      {c}
                    </span>
                  ))}
              </span>
              <span className="ep-part-amt">
                {(p.freq === 'yearly' ? 'yearly' : 'monthly') !== view && (
                  <span className="ep-part-conv">
                    = {formatMoney(inView(partMonthly(p), view), currency)}
                    {FREQS[view].short}
                  </span>
                )}
                {formatMoney(p.amount, currency)}
                <span className={`freq-tag ${p.freq === 'yearly' ? 'yr' : ''}`}>{p.freq === 'yearly' ? 'Yr' : 'Mo'}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Used by search: which item matches the words typed.
export function matchesSearch(item, words) {
  const text = [item.name, item.note, item.category, item.date, shortDate(item.date), ...Object.values(item.parts || {}).flatMap((p) => [p.name, p.category, p.note])]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return words.every((w) => text.includes(w));
}


// "5 Nov" (with the year when it isn't the year being shown).
export function shortDate(date, pk) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return null;
  const label = `${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
  return pk && date.slice(0, 4) !== String(pk).slice(0, 4) ? `${label} ${date.slice(0, 4)}` : label;
}

// What follows an amount: nothing for a one-time item (it's just that amount),
// /yr for a yearly one, otherwise /mo or /yr for the view (or spent / saved).
export function amountSuffix(item, view, noBudget) {
  if (noBudget) return ' spent';
  if (item?.track && view === 'yearly') return ' saved';
  const r = recurOf(item);
  if (r === 'once') return '';
  if (r === 'yearly') return FREQS.yearly.short;
  return FREQS[view].short;
}
