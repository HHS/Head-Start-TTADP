import PropTypes from 'prop-types';
import React from 'react';

export default function PrintToPdf({ disabled, className, id, onClick }) {
  const classes = `usa-button no-print ${className}`;
  return (
    <button
      type="button"
      id={id}
      className={classes}
      disabled={disabled}
      onClick={onClick || (() => window.print())}
    >
      Print to PDF
    </button>
  );
}

PrintToPdf.propTypes = {
  disabled: PropTypes.bool,
  className: PropTypes.string,
  id: PropTypes.string.isRequired,
  onClick: PropTypes.func,
};

PrintToPdf.defaultProps = {
  disabled: false,
  className: '',
  onClick: null,
};
