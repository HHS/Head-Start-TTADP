/* istanbul ignore file */
/*
 * Ignoring this file due to how hard it is to test the functionality.
 * The main reason is that the react testing library uses JSDOM, which doesn't
 * support the html attribute `contentEditable` (which the component is built upon)
 *
 * https://github.com/jsdom/jsdom/issues/1670
 *
 * Creating a test that checks it renders properly decreases the test suite below the
 * threshold as well.
 */

import { convertToRaw, EditorState } from 'draft-js';
import draftToHtml from 'draftjs-to-html';
import PropTypes from 'prop-types';
import React, { useEffect, useRef, useState } from 'react';
import { Editor } from 'react-draft-wysiwyg';
import 'react-draft-wysiwyg/dist/react-draft-wysiwyg.css';

import { getEditorState } from '../utils';
import { filterPastedContent } from '../utils/richTextPasteFilter';

const BASE_EDITOR_HEIGHT = '10rem';

/**
 * Component that provides basic Rich Text Editor.
 *
 * Args:
 * ariaLabel: Label describing the editor read by a screen reader
 * value: The value of the Editor
 * onChange: Called whenever there is a change typed in the editor
 */
const EMPTY_HTML = '<p></p>';

const toHtml = (state) => draftToHtml(convertToRaw(state.getCurrentContent()));

const createEditorState = (html) => {
  if (!html || html === EMPTY_HTML) {
    return EditorState.createEmpty();
  }
  return getEditorState(html);
};

const RichEditor = ({
  ariaLabel,
  value,
  onChange,
  onBlur,
  ariaRequired,
  ariaInvalid,
  ariaDescribedBy,
}) => {
  const [editorState, setEditorState] = useState(() => createEditorState(value));
  const lastHtmlRef = useRef(value || '');
  const editorWrapperRef = useRef(null);

  useEffect(() => {
    const incomingHtml = value || '';
    // Check if the editor currently has focus
    const editorHasFocus =
      editorWrapperRef.current && editorWrapperRef.current.contains(document.activeElement);

    // Don't update if the editor has focus - the user's local state is more current
    // than any incoming props during active editing
    if (editorHasFocus) {
      return;
    }

    // Only update if the content has actually changed
    if (incomingHtml !== lastHtmlRef.current) {
      lastHtmlRef.current = incomingHtml;
      setEditorState(createEditorState(incomingHtml));
    }
  }, [value]);

  // react-draft-wysiwyg only forwards a subset of aria-* props to the underlying
  // contenteditable, and does not support aria-required/aria-invalid. Apply them
  // directly to the editable node so required fields expose the same semantics a
  // native <textarea required aria-invalid> would.
  useEffect(() => {
    const editable = editorWrapperRef.current?.querySelector('[contenteditable="true"]');
    if (!editable) {
      return;
    }
    editable.setAttribute('aria-required', ariaRequired ? 'true' : 'false');
    editable.setAttribute('aria-invalid', ariaInvalid ? 'true' : 'false');
  }, [ariaRequired, ariaInvalid]);

  const handleEditorChange = (nextState) => {
    // turn pasted "• item" lines into real list items and drop unsupported formatting
    const state = filterPastedContent(editorState, nextState);
    setEditorState(state);
    const html = toHtml(state);
    const sanitizedHtml = html === EMPTY_HTML ? '' : html;
    lastHtmlRef.current = sanitizedHtml;
    onChange(sanitizedHtml);
  };

  return (
    <div ref={editorWrapperRef}>
      <Editor
        editorState={editorState}
        onBlur={onBlur}
        spellCheck
        onEditorStateChange={handleEditorChange}
        ariaLabel={ariaLabel}
        ariaDescribedBy={ariaDescribedBy}
        handlePastedText={() => false}
        tabIndex="0"
        editorStyle={{ border: '1px solid #565c65', minHeight: BASE_EDITOR_HEIGHT }}
        toolbar={{
          options: ['inline', 'blockType', 'list'],
          inline: {
            inDropdown: false,
            className: undefined,
            component: undefined,
            dropdownClassName: undefined,
            options: ['bold', 'italic', 'underline', 'strikethrough'],
          },
          blockType: {
            inDropdown: true,
            options: ['Normal', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'],
          },
          list: {
            inDrodown: false,
            options: ['unordered', 'ordered'],
          },
        }}
      />
    </div>
  );
};

RichEditor.propTypes = {
  value: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  ariaLabel: PropTypes.string.isRequired,
  onBlur: PropTypes.func,
  ariaRequired: PropTypes.bool,
  ariaInvalid: PropTypes.bool,
  ariaDescribedBy: PropTypes.string,
};

RichEditor.defaultProps = {
  value: '',
  onBlur: () => {},
  ariaRequired: false,
  ariaInvalid: false,
  ariaDescribedBy: undefined,
};

export default RichEditor;
