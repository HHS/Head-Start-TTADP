import PropTypes from 'prop-types';
import React from 'react';
import RichTextContent from './RichTextContent';

const ReadOnlyEditor = ({ value, ariaLabel }) => (
  <RichTextContent value={value} ariaLabel={ariaLabel} />
);

ReadOnlyEditor.propTypes = {
  value: PropTypes.string,
  ariaLabel: PropTypes.string.isRequired,
};

ReadOnlyEditor.defaultProps = {
  value: '',
};

export default ReadOnlyEditor;
