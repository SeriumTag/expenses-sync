import { MONTHS, recurOf } from '../lib/budget';
import { confirmTwice } from '../lib/confirm';
import { setPath } from '../lib/db';
import Modal from './Modal';
import SavingsTracker from './SavingsTracker';

// A savings pot from an earlier month that still has money in it: its balance
// in the month being shown, and withdrawing from it.
export default function PotSheet({ ledgerId, pk, pot, track, periods, currency, username, spending, onClose }) {
  const name = pot.item.name || 'Savings';
  const from = `${MONTHS[Number(pot.fromKey.slice(5, 7)) - 1]} ${pot.fromKey.slice(0, 4)}`;

  function removeFromList() {
    const msg = `Stop showing “${name}” from this month on? Its history is kept, and nothing is recorded as withdrawn.`;
    if (!confirmTwice(msg, `“${name}” from the list`)) return;
    onClose();
    setPath(`ledgers/${ledgerId}/tracks/${pot.id}/closed`, pk);
  }

  return (
    <Modal title={`🐷 ${name}`} onClose={onClose}>
      <div className="sheet compact-sheet">
        <p className="muted small pot-working">
          From {from}
          {recurOf(pot.item) === 'once' ? ' · one-time' : ''}. Shown every month until the money is withdrawn. It isn’t counted as an expense again.
        </p>
        <SavingsTracker ledgerId={ledgerId} itemId={pot.id} pk={pk} track={track} periods={periods} currency={currency} name={name} username={username} spending={spending} />
        <button className="delete-line" onClick={removeFromList}>
          Remove from list
        </button>
      </div>
    </Modal>
  );
}
