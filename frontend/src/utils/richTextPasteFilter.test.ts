import { convertFromRaw, convertToRaw, EditorState, Modifier } from 'draft-js';
import draftToHtml from 'draftjs-to-html';
import { filterPastedContent } from './richTextPasteFilter';

const contentFrom = (lines: string[], styles: string[] = []) =>
  convertFromRaw({
    entityMap: {},
    blocks: lines.map((text, i) => ({
      key: `b${i}`,
      text,
      type: 'unstyled',
      depth: 0,
      inlineStyleRanges: styles.map((style) => ({ offset: 0, length: text.length, style })),
      entityRanges: [],
      data: {},
    })),
  } as Parameters<typeof convertFromRaw>[0]);

const paste = (lines: string[], styles: string[] = []) => {
  const previous = EditorState.createEmpty();
  const next = EditorState.push(previous, contentFrom(lines, styles), 'insert-fragment');
  return { previous, next };
};

const blocksOf = (state: EditorState) =>
  convertToRaw(state.getCurrentContent()).blocks.map(({ text, type, depth }) => ({
    text,
    type,
    depth,
  }));

describe('filterPastedContent', () => {
  it.each([
    ['Word "Symbol" bullet (U+F0B7)', '\uF0B7\tFirst item'],
    ['middle dot', '· First item'],
    ['bullet', '•First item'],
    ['dash from a text file', '- First item'],
    ['asterisk from a text file', '* First item'],
  ])('turns a %s line into a bulleted list item', (_label, line) => {
    const { previous, next } = paste([line]);
    expect(blocksOf(filterPastedContent(previous, next))).toEqual([
      { text: 'First item', type: 'unordered-list-item', depth: 0 },
    ]);
  });

  it('turns numbered lines into a numbered list', () => {
    const { previous, next } = paste(['1. One', '2. Two']);
    expect(blocksOf(filterPastedContent(previous, next))).toEqual([
      { text: 'One', type: 'ordered-list-item', depth: 0 },
      { text: 'Two', type: 'ordered-list-item', depth: 0 },
    ]);
  });

  it('keeps numbering past 19', () => {
    const { previous, next } = paste(['19. Nineteen', '20. Twenty', '120. Hundred twenty']);
    expect(blocksOf(filterPastedContent(previous, next)).map((b) => [b.text, b.type])).toEqual([
      ['Nineteen', 'ordered-list-item'],
      ['Twenty', 'ordered-list-item'],
      ['Hundred twenty', 'ordered-list-item'],
    ]);
  });

  it('only filters the pasted blocks, not text already in the editor', () => {
    const previous = EditorState.createWithContent(contentFrom(['• typed by hand']));
    const existing = previous.getCurrentContent();
    const pasted = contentFrom(['· pasted']).getFirstBlock().set('key', 'pasted');
    const next = EditorState.push(
      previous,
      existing.merge({
        blockMap: existing.getBlockMap().set('pasted', pasted),
      }) as typeof existing,
      'insert-fragment'
    );

    expect(blocksOf(filterPastedContent(previous, next))).toEqual([
      { text: '• typed by hand', type: 'unstyled', depth: 0 },
      { text: 'pasted', type: 'unordered-list-item', depth: 0 },
    ]);
  });

  it('nests "o" bullets one level down', () => {
    const { previous, next } = paste(['· Parent', 'o Child']);
    expect(blocksOf(filterPastedContent(previous, next))).toEqual([
      { text: 'Parent', type: 'unordered-list-item', depth: 0 },
      { text: 'Child', type: 'unordered-list-item', depth: 1 },
    ]);
  });

  it('turns Word level-3 bullets (U+F0A7) into third-level list items', () => {
    const { previous, next } = paste(['· Parent', 'o Child', '\uF0A7\tGrandchild']);
    expect(blocksOf(filterPastedContent(previous, next))).toEqual([
      { text: 'Parent', type: 'unordered-list-item', depth: 0 },
      { text: 'Child', type: 'unordered-list-item', depth: 1 },
      { text: 'Grandchild', type: 'unordered-list-item', depth: 2 },
    ]);
  });

  it('nests lettered items under numbers and roman numerals under letters', () => {
    const { previous, next } = paste(['1. Goal', 'a. Sub-step', 'i. Detail']);
    const filtered = filterPastedContent(previous, next);
    expect(blocksOf(filtered)).toEqual([
      { text: 'Goal', type: 'ordered-list-item', depth: 0 },
      { text: 'Sub-step', type: 'ordered-list-item', depth: 1 },
      { text: 'Detail', type: 'ordered-list-item', depth: 2 },
    ]);
    const html = draftToHtml(convertToRaw(filtered.getCurrentContent()));
    expect(html.match(/<ol>/g)).toHaveLength(3);
  });

  describe('cursor position', () => {
    // pastes into "Hello world" the way Draft does, with the cursor at the given offset
    const pasteAt = (offset: number, lines: string[]) => {
      const start = EditorState.createWithContent(contentFrom(['Hello world']));
      const cursor = start.getSelection().merge({ anchorOffset: offset, focusOffset: offset });
      const previous = EditorState.acceptSelection(start, cursor);
      const content = Modifier.replaceWithFragment(
        previous.getCurrentContent(),
        cursor,
        contentFrom(lines).getBlockMap()
      );
      const next = EditorState.push(previous, content, 'insert-fragment');
      const filtered = filterPastedContent(previous, next);
      const selection = filtered.getSelection();
      const block = filtered.getCurrentContent().getBlockForKey(selection.getAnchorKey());
      return { selection, text: block.getText() };
    };

    it.each([
      ['at the end of a line', 11, 'two'],
      ['in the middle of a line', 5, 'two world'],
    ])('stays right after the pasted text when pasting %s', (_label, offset, text) => {
      const result = pasteAt(offset, [' one', '2. two']);
      expect(result.text).toBe(text);
      expect(result.selection.getAnchorOffset()).toBe(3);
      expect(result.selection.getFocusOffset()).toBe(3);
    });

    it('does not move when no prefix was removed', () => {
      const result = pasteAt(5, [' one', 'two']);
      expect(result.text).toBe('two world');
      expect(result.selection.getAnchorOffset()).toBe(3);
    });
  });

  it('leaves ordinary pasted text alone', () => {
    const { previous, next } = paste(['A normal sentence - with a dash.']);
    expect(blocksOf(filterPastedContent(previous, next))).toEqual([
      { text: 'A normal sentence - with a dash.', type: 'unstyled', depth: 0 },
    ]);
  });

  it('drops inline styles the toolbar cannot make and keeps the ones it can', () => {
    const { previous, next } = paste(['Styled'], ['BOLD', 'CODE']);
    const [block] = convertToRaw(filterPastedContent(previous, next).getCurrentContent()).blocks;
    expect(block.inlineStyleRanges.map((r) => r.style)).toEqual(['BOLD']);
  });

  it('does not filter changes that are not pastes', () => {
    const previous = EditorState.createEmpty();
    const next = EditorState.push(previous, contentFrom(['• typed by hand']), 'insert-characters');
    expect(filterPastedContent(previous, next)).toBe(next);
  });

  it('does not filter again when only the selection changes after a paste', () => {
    const { next } = paste(['• item']);
    const moved = EditorState.forceSelection(next, next.getSelection());
    expect(filterPastedContent(next, moved)).toBe(moved);
  });
});
