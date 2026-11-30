import type { ReactNode } from 'react';
import Modal from './Modal';

interface ConfirmModalProps {
  open: boolean;
  title: ReactNode;
  /** What going ahead will do, shown above the buttons. */
  children: ReactNode;
  onConfirm: () => void;
  onClose: () => void;
  confirmLabel?: string;
  cancelLabel?: string;
  /** For steps that destroy something. The confirm button turns red and focus
   *  starts on Cancel, so a stray Enter backs out instead of going ahead. */
  danger?: boolean;
}

/** Asks the organizer to confirm a step before it happens. Every confirmation
 *  in the app uses this, so they all look and behave the same: tap outside, ×
 *  or Cancel to back out. */
export default function ConfirmModal({
  open,
  title,
  children,
  onConfirm,
  onClose,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
}: ConfirmModalProps) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <p className="tk-hint tk-bconfirm-text">{children}</p>
      <div className="tk-modal-actions">
        <button className="tk-btn ghost" onClick={onClose} autoFocus={danger}>
          {cancelLabel}
        </button>
        <button
          className={danger ? 'tk-btn-danger' : 'tk-btn'}
          onClick={onConfirm}
          autoFocus={!danger}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
