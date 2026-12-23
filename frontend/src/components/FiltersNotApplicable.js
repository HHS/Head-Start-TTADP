import { faQuestionCircle } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import PropTypes from 'prop-types';
import React from 'react';
import colors from '../colors';
import Tooltip from './Tooltip';

const FiltersNotApplicable = ({ showLeadingDash, tooltipText }) => (
  <>
    <span className="ttahub-filters-not-applicable font-sans-xs margin-right-1">
      {showLeadingDash ? ' - Filters not applied' : 'Filters not applied'}
    </span>
    <Tooltip
      displayText={
        <FontAwesomeIcon icon={faQuestionCircle} color={colors.ttahubMediumBlue} size="lg" />
      }
      tooltipText={tooltipText}
      buttonLabel="Show filter information"
      hideUnderline
      className="smart-hub--overview-tool-tip"
    />
  </>
);

FiltersNotApplicable.defaultProps = {
  showLeadingDash: true,
  tooltipText: 'One or more of the selected filters cannot be applied to this data.',
};

FiltersNotApplicable.propTypes = {
  showLeadingDash: PropTypes.bool,
  tooltipText: PropTypes.string,
};

export default FiltersNotApplicable;
