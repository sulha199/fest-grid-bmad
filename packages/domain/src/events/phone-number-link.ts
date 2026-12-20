const WHATSAPP_NUMBER_HOSTS: readonly string[] = ['wa.me', 'wa.link', 'api.whatsapp.com'];

function lowerDecoded(value: string): string {
  try {
    return decodeURIComponent(value).toLowerCase();
  } catch {
    return value.toLowerCase(); // a malformed escape: judge the text as written
  }
}

/** True when `host` is `candidate` or a subdomain of it, matched on a label boundary (`notwa.me` is not `wa.me`). */
export function isHostOrSubdomain(host: string, candidate: string): boolean {
  return host === candidate || host.endsWith(`.${candidate}`);
}

/**
 * True when a link on this host and path carries a phone number (`wa.me`, `m.wa.me`, `wa.link`, `api.whatsapp.com`, `whatsapp.com/send`).
 * The one matcher: the registration picker (Story 12.1), the outbound link policy (Story 12.4) and `sanitizeEventLinks` (Story 12.8) all
 * call it; never write a second copy. It lives in this leaf module so `sanitizeEventLinks` can use it without an import cycle.
 */
export function carriesPhoneNumber(rawHost: string, rawPathname: string): boolean {
  // A DNS name may end in a dot (`wa.me.`), and a path may be written in another case or percent-encoded (`/%53end`): the same link.
  const host = rawHost.toLowerCase().replace(/\.+$/, '');
  const pathname = lowerDecoded(rawPathname);
  if (WHATSAPP_NUMBER_HOSTS.some((candidate) => isHostOrSubdomain(host, candidate))) {
    return true;
  }
  // `whatsapp.com/send` and `web.whatsapp.com/send`; `chat.whatsapp.com/<code>` (a group invite, no number) is not dropped.
  return isHostOrSubdomain(host, 'whatsapp.com') && (pathname === '/send' || pathname.startsWith('/send/'));
}
