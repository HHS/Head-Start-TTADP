import PropTypes from 'prop-types';
import React from 'react';
import useMarginFromConfig from '../../hooks/useMarginFromConfig';
import ContextMenu from '../ContextMenu';
import WidgetContainerSubtitle from './WidgetContainerSubtitle';
import './WidgetContainerTitleGroup.css';

const WidgetContainerTitleGroup = ({
  children,
  title,
  showHeaderBorder,
  subtitle,
  pagination,
  menuItems,
  titleMargin,
  menuClassNames,
  className,
}) => {
  const h2Margins = useMarginFromConfig(titleMargin);

  if (!title) {
    return null;
  }

  const renderSubtitle = () => {
    if (typeof subtitle === 'string') {
      return (
        <div className="margin-bottom-3">
          <WidgetContainerSubtitle>{subtitle}</WidgetContainerSubtitle>
        </div>
      );
    }

    return subtitle;
  };

  return (
    <div
      className={`smart-hub--table-widget-container  ${showHeaderBorder ? 'border-bottom smart-hub-border-base-lighter' : ''} ${className}`}
    >
      <div
        className={`smart-hub--table-widget-title-layout ${menuItems.length > 0 ? 'smart-hub--table-widget-title-layout-with-menu' : ''}`}
      >
        <div className="smart-hub--table-widget-heading-titles">
          <h2 className={`smart-hub--table-widget-heading ${h2Margins} font-sans-lg`}>{title}</h2>
          {renderSubtitle()}
        </div>
        {children && <div className="smart-hub--table-widget-title-slot">{children}</div>}
        {menuItems.length > 0 && (
          <div className={`smart-hub--table-widget-actions ${menuClassNames}`}>
            <ContextMenu menuItems={menuItems} label={`Open Actions for ${title}`} />
          </div>
        )}
        {pagination && <div className="smart-hub--table-widget-pagination">{pagination}</div>}
      </div>
    </div>
  );
};

WidgetContainerTitleGroup.propTypes = {
  children: PropTypes.node,
  title: PropTypes.string,
  subtitle: PropTypes.oneOfType([PropTypes.string, PropTypes.node]),
  showHeaderBorder: PropTypes.bool,
  pagination: PropTypes.node,
  menuItems: PropTypes.arrayOf(
    PropTypes.shape({
      label: PropTypes.string,
      onClick: PropTypes.func,
    })
  ),
  titleMargin: PropTypes.shape({
    bottom: PropTypes.number,
    top: PropTypes.number,
    right: PropTypes.number,
    left: PropTypes.number,
  }),
  className: PropTypes.string,
  menuClassNames: PropTypes.string,
};

WidgetContainerTitleGroup.defaultProps = {
  children: null,
  pagination: null,
  title: '',
  subtitle: '',
  showHeaderBorder: false,
  menuItems: [],
  className: 'padding-x-3 padding-top-3',
  menuClassNames: '',
  titleMargin: {
    bottom: 0,
    top: 0,
    left: 0,
    right: 0,
  },
};

export default WidgetContainerTitleGroup;
