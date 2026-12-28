import PropTypes from 'prop-types';
import React from 'react';
import Modal from '../Modal';

const DeleteFileModal = ({ modalRef, onFileRemoved, files, index }) => {
  const onDeleteFile = () => {
    // Removing the last file can unmount this modal, which clears the ref.
    onFileRemoved(index).then(() => modalRef.current?.toggleModal(false));
  };

  return (
    <>
      <Modal
        modalRef={modalRef}
        onOk={onDeleteFile}
        modalId="DeleteFileModal"
        title="Delete File"
        okButtonText="Delete"
        okButtonAriaLabel="Confirm delete"
      >
        <p>
          Are you sure you want to delete {files[index] ? files[index].originalFileName : null} ?
        </p>
        <p>This action cannot be undone.</p>
      </Modal>
    </>
  );
};

DeleteFileModal.propTypes = {
  modalRef: PropTypes.oneOfType([PropTypes.func, PropTypes.shape()]).isRequired,
  onFileRemoved: PropTypes.func.isRequired,
  index: PropTypes.number,
  // eslint-disable-next-line react/forbid-prop-types
  files: PropTypes.arrayOf(PropTypes.object).isRequired,
};

DeleteFileModal.defaultProps = {
  index: null,
};

export default DeleteFileModal;
