import { Button } from '@trussworks/react-uswds';
import type { ModalRef } from '@trussworks/react-uswds/lib/components/Modal/Modal';
import React, { useEffect, useRef } from 'react';
import VanillaModal from './VanillaModal';

export const DECLINE_MODAL_HEADING = 'Are you sure you want to decline this request?';
export const DECLINE_MODAL_BODY =
  'You won’t be able to edit this request and it will be moved to the Resolved TTA requests table.';

interface DeclineTtaRequestModalProps {
  isOpen: boolean;
  /** the reviewer or COR confirms the decline */
  onDecline: () => void;
  /** the modal was dismissed without declining: Cancel, the close button, Escape or the overlay */
  onCancel: () => void;
}

/**
 * Asks the reviewer or COR to confirm before they decline a TTA request, since a declined
 * request is locked against any further change.
 */
export default function DeclineTtaRequestModal({
  isOpen,
  onDecline,
  onCancel,
}: DeclineTtaRequestModalProps): React.ReactElement {
  const modalRef = useRef<ModalRef>(null);

  useEffect(() => {
    modalRef.current?.toggleModal(undefined, isOpen);
  }, [isOpen]);

  return (
    <VanillaModal
      className="maxw-mobile-lg"
      forceAction={false}
      heading={DECLINE_MODAL_HEADING}
      id="decline-tta-request"
      modalRef={modalRef}
      onClose={onCancel}
    >
      <p className="margin-top-0">{DECLINE_MODAL_BODY}</p>
      <div className="display-flex">
        <Button type="button" secondary className="margin-right-2" onClick={onDecline}>
          Decline
        </Button>
        <Button type="button" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </VanillaModal>
  );
}
