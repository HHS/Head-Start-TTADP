declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[];
  }
}

/**
 * Pushes an event to the Google Tag Manager dataLayer. The dataLayer only exists when the GTM
 * script is on the page, so this does nothing when GTM is off.
 *
 * In local development (`yarn start:gtm`) each event is also logged to the console, so you can
 * check analytics events without access to GTM or Google Analytics.
 */
export default function pushToDataLayer(event: Record<string, unknown>): void {
  if (!window.dataLayer || !Array.isArray(window.dataLayer)) {
    return;
  }

  window.dataLayer.push(event);

  if (process.env.NODE_ENV === 'development') {
    console.info('[dataLayer]', event);
  }
}
