import { parse } from 'query-string';

// query-string decodes through decode-uri-component, which is patched to stay CommonJS
// (see frontend/.yarn/patches). Malformed input reaches its fallback decoder.
describe('query-string decoding', () => {
  it('decodes plus signs, encoded characters and repeated keys', () => {
    expect({ ...parse('?name=Caf%C3%A9+One&sum=1%2B1&region=1&region=14') }).toEqual({
      name: 'Café One',
      sum: '1+1',
      region: ['1', '14'],
    });
  });

  it('keeps malformed percent encoding instead of throwing', () => {
    expect({ ...parse('?rate=100%&name=%C3%A9%80') }).toEqual({ rate: '100%', name: 'é%80' });
  });
});
