/**
 * Does the app run on Shipholm? Its address is under shipholm.dev, or a name of its own under
 * skolappar.org / skolappar.com (only Shipholm gives those out). The same rule as `onShipholm` in
 * server/mailings.mjs – a test holds the two together.
 */
export function onShipholm(...urls: Array<string | null | undefined>): boolean {
  return urls.some((u) => {
    if (!u) return false;
    try {
      const h = new URL(u).hostname.toLowerCase();
      return h.endsWith('.shipholm.dev') || ['skolappar.org', 'skolappar.com'].some((d) => h.endsWith(`.${d}`) && h !== `www.${d}`);
    } catch {
      return false;
    }
  });
}

/** The host name of an address, for showing where an app runs; null when it is not an address. */
export function hostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** Is an app listed (approved or featured), so that its page at /app/<slug> answers? */
export const isListed = (status: string | null | undefined) => status === 'approved' || status === 'featured';
