import { Modal, ModalHeading } from '@trussworks/react-uswds';
import PropTypes from 'prop-types';
import React, { useEffect } from 'react';

const HEADING_LEVELS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

export default function VanillaModal({
  heading,
  children,
  modalRef,
  className,
  id,
  forceAction,
  headingLevel,
  onClose,
}) {
  // strip everything but letters and numbers
  const regex = /[^a-zA-Z0-9]/g;

  const textForHeadingId = id || heading;
  const modalId = `modal-${textForHeadingId.toLowerCase().replace(regex, '-')}`;
  const headingId = `${modalId}-heading`;
  const resolvedHeadingLevel = HEADING_LEVELS.includes(headingLevel) ? headingLevel : 'h2';
  const isDefaultHeadingLevel = resolvedHeadingLevel === 'h2';
  const handleClick = (event) => {
    if (event.target.closest?.('.usa-modal__close')) {
      onClose?.();
    }
  };
  // The overlay closes the modal on click but sits outside the element that receives
  // our props, so listen at the document level to keep callers in sync with it.
  useEffect(() => {
    if (!onClose || forceAction) return undefined;
    const handleOverlayClick = (event) => {
      if (event.target.matches?.(`.usa-modal-overlay[aria-controls="${modalId}"]`)) {
        onClose();
      }
    };
    // USWDS closes on document capture, before React key handlers can read the open state.
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && modalRef.current?.modalIsOpen) {
        onClose();
      }
    };
    document.addEventListener('click', handleOverlayClick);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('click', handleOverlayClick);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [forceAction, modalId, modalRef, onClose]);

  return (
    <Modal
      className={`ttahub-vanilla-modal ${className}`}
      ref={modalRef}
      id={modalId}
      aria-labelledby={headingId}
      aria-describedby={`${modalId}-description`}
      forceAction={forceAction}
      onClick={handleClick}
    >
      {isDefaultHeadingLevel ? (
        <ModalHeading id={headingId}>{heading}</ModalHeading>
      ) : (
        React.createElement(
          resolvedHeadingLevel,
          { id: headingId, className: 'usa-modal__heading' },
          heading
        )
      )}
      <div id={`${modalId}-description`}>{children}</div>
    </Modal>
  );
}

VanillaModal.propTypes = {
  heading: PropTypes.oneOfType([PropTypes.string, PropTypes.node]).isRequired,
  children: PropTypes.node.isRequired,
  className: PropTypes.string,
  modalRef: PropTypes.oneOfType([PropTypes.func, PropTypes.shape()]).isRequired,
  id: PropTypes.string,
  forceAction: PropTypes.bool,
  headingLevel: PropTypes.oneOf(HEADING_LEVELS),
  onClose: PropTypes.func,
};

VanillaModal.defaultProps = {
  className: '',
  id: '',
  forceAction: false,
  headingLevel: 'h2',
};
