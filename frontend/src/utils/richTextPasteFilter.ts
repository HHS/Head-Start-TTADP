import { EditorState } from 'draft-js';
import { filterEditorState } from 'draftjs-filters';

/**
 * Cleans up content pasted into the rich text editor (RichEditor.js).
 *
 * Word, PDFs and plain text files often paste bulleted/numbered lists as plain
 * lines that start with the bullet character ("·", "•", U+F0B7, "1.", ...).
 * draftjs-filters turns those lines into real list items and strips the prefix,
 * so the list toolbar button toggles the list instead of adding a second bullet.
 * It also drops any formatting the editor toolbar can't produce.
 */

// Rules are tried in order and the first match wins.
export const PASTE_BLOCK_TEXT_RULES = [
  // Not covered by the library defaults: Word's private-use "Symbol" bullet
  // (U+F0B7), small squares, and markdown-ish "- "/"* " from text files.
  // Private-use characters are invisible in most editors, so write them as escapes.
  { test: '^(\uF0B7|▪)\\s*', type: 'unordered-list-item', depth: 0 },
  { test: '^[-*][ \t]', type: 'unordered-list-item', depth: 0 },
  // Copied from draftjs-filters' built-in BLOCK_PREFIX_RULES, which aren't exported
  // and are replaced as soon as custom rules are passed.
  { test: '^(· |•\t|•|📷 |\t| \t)', type: 'unordered-list-item', depth: 0 },
  { test: '^(◦|o |o\t)', type: 'unordered-list-item', depth: 1 },
  { test: '^(§ |\uF0A7\t|◾)', type: 'unordered-list-item', depth: 2 },
  // the library's default only matches 0-19; match any number so long lists convert fully
  { test: '^\\d+\\.[ \t]', type: 'ordered-list-item', depth: 0 },
  {
    test: '^x{0,1}(i|ii|iii|iv|v|vi|vii|viii|ix|x)\\.[ \t]',
    type: 'ordered-list-item',
    depth: 2,
  },
  // after the roman numerals, so "i.", "v." and "x." are read as numerals
  { test: '^[a-z]\\.[ \t]', type: 'ordered-list-item', depth: 1 },
];

// Matches the editor toolbar in RichEditor.js.
export const PASTE_FILTER_CONFIG = {
  blocks: [
    'header-one',
    'header-two',
    'header-three',
    'header-four',
    'header-five',
    'header-six',
    'unordered-list-item',
    'ordered-list-item',
  ],
  styles: ['BOLD', 'ITALIC', 'UNDERLINE', 'STRIKETHROUGH'],
  // Pasted links have always come through; keep them, but only their URL.
  entities: [{ type: 'LINK', attributes: ['url'] }],
  maxNesting: 4,
  whitespacedCharacters: ['\t'],
  blockTextRules: PASTE_BLOCK_TEXT_RULES,
};

/**
 * Filters the editor state if the change was a paste, otherwise returns it as is.
 * Only the blocks the paste created or changed are filtered; the rest of the
 * document is kept exactly as it was.
 */
export const filterPastedContent = (
  previousState: EditorState | null,
  nextState: EditorState
): EditorState => {
  const isPaste =
    nextState.getLastChangeType() === 'insert-fragment' &&
    (!previousState || previousState.getCurrentContent() !== nextState.getCurrentContent());

  if (!isPaste) {
    return nextState;
  }

  const filteredState = filterEditorState(PASTE_FILTER_CONFIG, nextState);
  const previousContent = previousState?.getCurrentContent();
  const nextContent = nextState.getCurrentContent();
  const filteredContent = filteredState.getCurrentContent();
  // Draft keeps the same block object for every block the paste didn't touch
  const isUntouched = (key: string) =>
    previousContent?.getBlockForKey(key) === nextContent.getBlockForKey(key);

  const blockMap = nextContent
    .getBlockMap()
    .filter((_block, key) => isUntouched(key) || filteredContent.getBlockMap().has(key))
    .map((block, key) => (isUntouched(key) ? block : filteredContent.getBlockForKey(key)));

  // The library only moves the cursor when its block was removed. When a list prefix
  // was stripped from the cursor's block, move the cursor back by the same amount.
  let selection = filteredState.getSelection();
  const cursorKey = selection.getAnchorKey();
  const pastedBlock = nextContent.getBlockForKey(cursorKey);
  const filteredBlock = blockMap.get(cursorKey);
  if (selection === nextState.getSelection() && pastedBlock && filteredBlock) {
    const removed = pastedBlock.getLength() - filteredBlock.getLength();
    const offset = Math.max(0, selection.getAnchorOffset() - removed);
    selection = selection.merge({ anchorOffset: offset, focusOffset: offset });
  }

  return EditorState.set(filteredState, {
    currentContent: filteredContent.merge({ blockMap }),
    selection,
  });
};
