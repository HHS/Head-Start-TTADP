import escapeLike from './escapeLike';

describe('escapeLike', () => {
  it.each([
    ['abc', 'abc'],
    ['R01-TR-23-1035', 'R01-TR-23-1035'],
    ['50%', '50\\%'],
    ['a_b', 'a\\_b'],
    ['a\\b', 'a\\\\b'],
    ['(9_9%9\\)', '(9\\_9\\%9\\\\)'],
  ])('escapes %j as %j', (value, expected) => {
    expect(escapeLike(value)).toBe(expected);
  });
});
