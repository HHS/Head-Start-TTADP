import PropTypes from 'prop-types';
import React, { useContext } from 'react';
import { Redirect } from 'react-router-dom';
import { canSeeBehindFeatureFlag } from '../permissions';
import UserContext from '../UserContext';

export default function FeatureFlag({ flag, renderNotFound, children }) {
  const { user } = useContext(UserContext) || {};

  if (!canSeeBehindFeatureFlag(user, flag)) {
    if (renderNotFound) {
      return <Redirect to="/something-went-wrong/404" />;
    }
    return null;
  }
  return children;
}

FeatureFlag.propTypes = {
  flag: PropTypes.string.isRequired,
  renderNotFound: PropTypes.bool,
  children: PropTypes.node.isRequired,
};

FeatureFlag.defaultProps = {
  renderNotFound: false,
};
