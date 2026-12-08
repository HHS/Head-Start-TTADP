import useResizeObserver from '@react-hook/resize-observer';
import PropTypes from 'prop-types';
import React, { useEffect, useRef, useState } from 'react';
import Tooltip from './Tooltip';

export default function TextTrim({ text, position, hideUnderline }) {
  const [isTruncated, setIsTruncated] = useState(false);
  const [containerWidth, setContainerWidth] = useState(0);
  const hiddenTextRef = useRef(null);
  const containerRef = useRef(null);

  const checkTruncation = () => {
    if (hiddenTextRef.current && containerRef.current) {
      const hiddenWidth = hiddenTextRef.current.offsetWidth;
      const computedStyle = window.getComputedStyle(containerRef.current);
      const paddingLeft = parseFloat(computedStyle.paddingLeft) || 0;
      const paddingRight = parseFloat(computedStyle.paddingRight) || 0;
      const availableWidth = containerRef.current.offsetWidth - (paddingLeft + paddingRight);

      setContainerWidth(availableWidth);
      setIsTruncated(Boolean(text) && hiddenWidth > availableWidth);
    }
  };

  useResizeObserver(containerRef, checkTruncation);
  useResizeObserver(hiddenTextRef, checkTruncation);

  useEffect(() => {
    checkTruncation();
    window.addEventListener('resize', checkTruncation);
    return () => window.removeEventListener('resize', checkTruncation);
  }, [text]);

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      {isTruncated && text ? (
        <Tooltip
          displayText={text}
          tooltipText={text}
          buttonLabel="click to reveal"
          className="text-trim-tooltip"
          maxWidth={containerWidth}
          position={position}
          hideUnderline={hideUnderline}
        />
      ) : (
        <span
          style={{
            display: 'block',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            lineHeight: 1.7,
          }}
        >
          {text}
        </span>
      )}
      <div
        ref={hiddenTextRef}
        aria-hidden="true"
        style={{
          position: 'absolute',
          visibility: 'hidden',
          whiteSpace: 'nowrap',
          left: '-9999px',
          top: 0,
        }}
      >
        {text}
      </div>
    </div>
  );
}

TextTrim.propTypes = {
  text: PropTypes.oneOfType([PropTypes.string, PropTypes.node]).isRequired,
  position: PropTypes.string,
  hideUnderline: PropTypes.bool,
};

TextTrim.defaultProps = {
  position: 'top',
  hideUnderline: false,
};
