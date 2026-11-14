import { create } from 'zustand';

/** Must match MOBILE_APP_SCHEME on the server, and the native URL schemes. */
export const APP_SCHEME = 'moptic';

/**
 * The code from the server's "Open M-Optic app" button:
 * `moptic://rate?code=<the full QR link, URL-encoded>`. Anything else → null.
 *
 * Parsed by hand: React Native's URL polyfill has no working `searchParams`.
 */
export function parseRatingDeepLink(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = /^([a-z][a-z0-9+.-]*):\/\/rate\/?(?:\?([^#]*))?/i.exec(url.trim());
  if (!match || match[1].toLowerCase() !== APP_SCHEME || !match[2]) return null;

  for (const pair of match[2].split('&')) {
    const eq = pair.indexOf('=');
    if (eq < 0 || pair.slice(0, eq) !== 'code') continue;
    try {
      const code = decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, ' ')).trim();
      return code || null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Where to go once the customer is signed in: the scanner (they tapped Rate
 * as a guest) or straight to the form (they opened a rating link as a guest,
 * or before navigation was ready).
 */
export type RatingIntent = { kind: 'scan' } | { kind: 'code'; code: string };

type PendingIntent = RatingIntent & {
  at: number;
  /** A guest has been sent to Login for this intent once already. */
  loginShown: boolean;
};

/** A guest who backs out of Login and returns much later shouldn't be surprised. */
const INTENT_TTL_MS = 10 * 60 * 1000;

type RatingIntentStore = {
  pending: PendingIntent | null;
  setPending: (intent: RatingIntent) => void;
  markLoginShown: () => void;
  /** Returns the pending intent (if still fresh) and clears it. */
  take: () => RatingIntent | null;
};

export const useRatingIntent = create<RatingIntentStore>((set, get) => ({
  pending: null,
  setPending: intent =>
    set({ pending: { ...intent, at: Date.now(), loginShown: false } }),
  markLoginShown: () => {
    const { pending } = get();
    if (pending) set({ pending: { ...pending, loginShown: true } });
  },
  take: () => {
    const { pending } = get();
    set({ pending: null });
    if (!pending || Date.now() - pending.at > INTENT_TTL_MS) return null;
    return pending.kind === 'code'
      ? { kind: 'code', code: pending.code }
      : { kind: 'scan' };
  },
}));
