/**
 * Hosts whose product pages open the app (Universal Links / App Links). Must
 * match the iOS associated domains and the Android intent filter.
 */
const PRODUCT_LINK_HOST = /^(?:www\.)?mopticstore\.com$/i;

/**
 * The product slug from a store link,
 * `https://mopticstore.com/<en|km>/products/<slug>`, or null for anything else.
 * The slug is what the API's `/products/slug/{slug}` takes.
 *
 * Parsed by hand: React Native's URL polyfill has no working `searchParams`.
 */
export function parseProductDeepLink(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = /^https:\/\/([^/?#]+)\/(?:en|km)\/products\/([^/?#]+)\/?(?:[?#].*)?$/i.exec(
    url.trim(),
  );
  if (!match || !PRODUCT_LINK_HOST.test(match[1])) return null;
  try {
    return decodeURIComponent(match[2]).trim() || null;
  } catch {
    return null;
  }
}
