import pushToDataLayer from './dataLayer';

describe('pushToDataLayer', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  let infoSpy: jest.SpyInstance;

  beforeEach(() => {
    window.dataLayer = [];
    infoSpy = jest.spyOn(console, 'info').mockImplementation(() => {});
  });

  afterEach(() => {
    delete window.dataLayer;
    process.env.NODE_ENV = originalNodeEnv;
    infoSpy.mockRestore();
  });

  it('pushes the event to the dataLayer', () => {
    pushToDataLayer({ event: 'test_event', value: 1 });

    expect(window.dataLayer).toEqual([{ event: 'test_event', value: 1 }]);
  });

  it('does nothing when the dataLayer is missing', () => {
    delete window.dataLayer;

    expect(() => pushToDataLayer({ event: 'test_event' })).not.toThrow();
    expect(window.dataLayer).toBeUndefined();
    expect(infoSpy).not.toHaveBeenCalled();
  });

  it('logs the event in development', () => {
    process.env.NODE_ENV = 'development';

    pushToDataLayer({ event: 'test_event' });

    expect(infoSpy).toHaveBeenCalledWith('[dataLayer]', { event: 'test_event' });
  });

  it('does not log the event outside development', () => {
    process.env.NODE_ENV = 'production';

    pushToDataLayer({ event: 'test_event' });

    expect(infoSpy).not.toHaveBeenCalled();
  });
});
