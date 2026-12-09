import { normalizePath, trackEvent } from './analytics';

describe('analytics', () => {
  describe('trackEvent', () => {
    beforeEach(() => {
      window.dataLayer = [];
    });

    afterEach(() => {
      delete window.dataLayer;
      jest.restoreAllMocks();
    });

    it('pushes the event and its params to the data layer', () => {
      trackEvent('test_event', { page: '/a', count: 2 });

      expect(window.dataLayer).toEqual([{ event: 'test_event', page: '/a', count: 2 }]);
    });

    it('clears reset keys the event does not set', () => {
      trackEvent('test_event', { topic: 'region' }, ['topic', 'condition']);

      expect(window.dataLayer).toHaveLength(1);
      expect(window.dataLayer[0]).toEqual({
        event: 'test_event',
        topic: 'region',
        condition: undefined,
      });
      expect(Object.keys(window.dataLayer[0])).toContain('condition');
    });

    it('does nothing when the data layer is missing', () => {
      delete window.dataLayer;

      expect(() => trackEvent('test_event')).not.toThrow();
      expect(window.dataLayer).toBeUndefined();
    });

    it('does not throw when pushing fails', () => {
      jest.spyOn(console, 'log').mockImplementation(() => {});
      window.dataLayer.push = jest.fn(() => {
        throw new Error('error');
      });

      expect(() => trackEvent('test_event')).not.toThrow();
      expect(console.log).toHaveBeenCalled();
    });
  });

  describe('normalizePath', () => {
    it.each([
      ['/regional-dashboard', '/regional-dashboard'],
      [
        '/recipient-tta-records/123/region/1/tta-history',
        '/recipient-tta-records/:id/region/:id/tta-history',
      ],
      ['/account/group/9c0e7f4a-1b2c-4d3e-8f9a-0b1c2d3e4f5a', '/account/group/:id'],
      [
        '/dashboards/regional-dashboard/activity-reports',
        '/dashboards/regional-dashboard/activity-reports',
      ],
      ['/', '/'],
    ])('normalizes %s to %s', (pathname, expected) => {
      expect(normalizePath(pathname)).toBe(expected);
    });
  });
});
