export const HOME = '/cases';

const SIGN_IN = '/sign-in';

/** Only to resolve paths against; nothing is ever sent there. */
const HERE = 'https://otc-rescue.invalid';

/** Signing in itself, and what the server keeps for itself. The router ignores letter case. */
const NOT_A_PLACE = /^\/(sign-in|api|assets)(\/|$)/i;

/** A path of this application, as the browser reads it, or else the cases. */
export function safeReturnTo(raw: string | null): string {
  if (!raw?.startsWith('/') || !URL.canParse(raw, HERE)) return HOME;
  const { origin, pathname, search, hash } = new URL(raw, HERE);
  // Dots can resolve to a path that starts with two slashes, which is another site again.
  if (origin !== HERE || pathname.startsWith('//') || NOT_A_PLACE.test(pathname)) return HOME;
  return pathname + search + hash;
}

/** The address of signing in, after which the person gets to `place`; the cases go without saying. */
export function signInAddress(place: string = HOME): string {
  if (place === HOME || place === '/') return SIGN_IN;
  return `${SIGN_IN}?${new URLSearchParams({ returnTo: place }).toString()}`;
}
