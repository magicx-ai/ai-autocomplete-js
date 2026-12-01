import { CDN_HOSTS, DEFAULT_SUGGEST_ENDPOINT } from "./auth";

/** The image CDN origin (always https) for a suggest endpoint, or null when it has none. */
export function imageCdnOrigin(endpoint: string | undefined): string | null {
  let host: string;
  try {
    host = new URL(endpoint ?? DEFAULT_SUGGEST_ENDPOINT).host;
  } catch {
    return null;
  }
  const cdnHost = CDN_HOSTS.get(host);
  return cdnHost ? `https://${cdnHost}` : null;
}

/** One hint per document and origin, re-inserted rather than duplicated. */
const hints = new WeakMap<Document, Map<string, HTMLLinkElement>>();

/**
 * Asks the browser to open a connection to the image CDN now, so the images in
 * the coming /suggest response skip the DNS lookup and TLS handshake (about
 * 300ms on a cold connection). Called as each request goes out: re-inserting
 * the hint makes the browser re-check it, which reopens a connection it closed
 * while idle.
 *
 * No crossorigin attribute: images load as plain <img> requests, which send
 * cookies, and the browser only hands a preconnected connection to requests
 * with the same credentials mode. The starting-state fetch to this host does
 * not warm it for the same reason — fetch() sends none cross-origin.
 *
 * `doc` is the widget's own document, so a widget mounted in an iframe warms
 * that frame's connections.
 */
export function preconnectImageCdn(doc: Document, endpoint: string | undefined): void {
  if (!doc.head) return;
  const origin = imageCdnOrigin(endpoint);
  if (!origin) return;
  let byOrigin = hints.get(doc);
  if (!byOrigin) {
    byOrigin = new Map();
    hints.set(doc, byOrigin);
  }
  let link = byOrigin.get(origin);
  if (!link) {
    link = doc.createElement("link");
    link.rel = "preconnect";
    link.href = origin;
    byOrigin.set(origin, link);
  }
  doc.head.append(link);
}
