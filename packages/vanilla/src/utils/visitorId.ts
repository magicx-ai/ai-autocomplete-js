/** First-party cookie holding the visitor id. The Shopify embed uses the same one. */
const VISITOR_COOKIE = "aia_vid";
const VISITOR_MAX_AGE_S = 365 * 24 * 60 * 60;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type AnalyticsConsent = boolean | (() => boolean | undefined);

/**
 * The shopper's answer: true (allowed), false (declined), or undefined while it
 * is not known. A host function that throws, or returns anything but a boolean,
 * has not given one.
 */
export function readAnalyticsConsent(consent: AnalyticsConsent | undefined): boolean | undefined {
  let answer: unknown = consent;
  if (typeof consent === "function") {
    try {
      answer = consent();
    } catch {
      return undefined;
    }
  }
  return typeof answer === "boolean" ? answer : undefined;
}

function storedValue(doc: Document): string | undefined {
  return doc.cookie.match(new RegExp(`(?:^|; )${VISITOR_COOKIE}=([^;]*)`))?.[1];
}

/**
 * The stored visitor id, or a new one, with its year renewed. Undefined where
 * the cookie does not stick (cookies blocked, a sandboxed frame): an id that
 * lasts one page would count every page as a new visitor.
 */
export function keepVisitorId(doc: Document): string | undefined {
  try {
    const stored = storedValue(doc);
    const id = stored && UUID_V4.test(stored) ? stored : crypto.randomUUID();
    const secure = doc.location?.protocol === "https:" ? "; Secure" : "";
    doc.cookie = `${VISITOR_COOKIE}=${id}; Path=/; Max-Age=${VISITOR_MAX_AGE_S}; SameSite=Lax${secure}`;
    return storedValue(doc) === id ? id : undefined;
  } catch {
    return undefined;
  }
}

/** Removes the stored visitor id: it must not outlive a declined consent. */
export function forgetVisitorId(doc: Document): void {
  try {
    if (storedValue(doc) === undefined) return;
    doc.cookie = `${VISITOR_COOKIE}=; Path=/; Max-Age=0`;
  } catch {
    // Cookies unavailable: nothing is stored.
  }
}
