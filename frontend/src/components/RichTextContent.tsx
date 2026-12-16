import parse from 'html-react-parser';
import React from 'react';
import { sanitizeRichText } from '../utils';
import './RichTextContent.css';

const HTML_TAG = /<[a-z][\s\S]*>/i;

/**
 * True when the value is a string with no HTML tags in it
 */
export const isPlainText = (value: unknown): boolean =>
  typeof value === 'string' && !HTML_TAG.test(value);

interface RichTextContentProps {
  // HTML saved by the rich text editor, plain text, or already-rendered JSX
  value?: React.ReactNode;
  ariaLabel?: string;
  className?: string;
}

/**
 * The one way we render saved rich text read-only.
 *
 * Renders the HTML the editor saved (sanitized), not a read-only Draft.js editor,
 * so the spacing, blank lines and lists people typed are kept and styled by
 * RichTextContent.css.
 */
export default function RichTextContent({
  value = '',
  ariaLabel = 'Content',
  className = '',
}: RichTextContentProps) {
  // sometimes callers pass JSX (or null)
  if (value !== null && typeof value === 'object') {
    return value as React.ReactElement;
  }

  if (value === null || value === undefined || typeof value === 'boolean') {
    return null;
  }

  if (typeof value === 'number' || isPlainText(value)) {
    // older plain-text values use newlines for line breaks; keep them visible
    return (
      <span className="text-pre-wrap" data-text="true">
        {value}
      </span>
    );
  }

  const classes = ['ttahub-rich-text', className].filter(Boolean).join(' ');

  return (
    // biome-ignore lint/a11y/useSemanticElements: fieldset is for form controls; this is read-only content that needs a name
    <div className={classes} role="group" aria-label={ariaLabel}>
      {parse(sanitizeRichText(value as string))}
    </div>
  );
}
