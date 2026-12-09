type AnalyticsValue = string | number | boolean | string[] | undefined;

export type AnalyticsParams = Record<string, AnalyticsValue>;

declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[];
  }
}

/**
 * Pushes an event to the Google Tag Manager data layer. Does nothing when GTM isn't loaded
 * (local development and the color dev environments).
 *
 * The data layer keeps values from earlier pushes, so a parameter set by one event would
 * otherwise show up on later events that don't set it. Any key in resetKeys that params
 * doesn't set is pushed as undefined to clear it.
 */
export const trackEvent = (
  event: string,
  params: AnalyticsParams = {},
  resetKeys: string[] = []
): void => {
  try {
    if (!Array.isArray(window.dataLayer)) {
      return;
    }

    const reset = Object.fromEntries(resetKeys.map((key) => [key, undefined]));
    window.dataLayer.push({ ...reset, ...params, event });
  } catch (err) {
    // Analytics failures must never break the page
    console.log(`Error sending ${event} to Google Analytics`, err);
  }
};

const ID_SEGMENT = /^(\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/**
 * Replaces numeric and UUID path segments with ":id", so analytics never receives recipient,
 * report or grant IDs and each page reports as one page.
 * For example, /recipient-tta-records/123/region/1/tta-history becomes
 * /recipient-tta-records/:id/region/:id/tta-history.
 */
export const normalizePath = (pathname: string): string =>
  pathname
    .split('/')
    .map((segment) => (ID_SEGMENT.test(segment) ? ':id' : segment))
    .join('/');
