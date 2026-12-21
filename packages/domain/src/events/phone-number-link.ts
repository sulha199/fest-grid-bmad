const WHATSAPP_NUMBER_HOSTS: readonly string[] = ['wa.me', 'wa.link', 'api.whatsapp.com'];

// One ASCII escape (`%00` to `%7F`) on its own, or a run of high-byte escapes (`%80` to `%FF`, one UTF-8 character or more).
const PERCENT_ESCAPE = /%[0-7][0-9a-fA-F]|(?:%[89a-fA-F][0-9a-fA-F])+/g;
// A text is decoded again while it still changes, up to this many passes ("%25252B62..." is three layers); the bound ends any loop.
const MAX_DECODE_PASSES = 8;

/**
 * Decodes a URL part the way a browser or a chat app would read it, but never lets one bad byte hide the rest: every ASCII escape is
 * decoded on its own (`%2B`, `%30`), only a run of high-byte escapes is decoded as UTF-8, and a run that is not valid UTF-8 or a lone
 * `%zz` stays as written. The pass repeats until the text no longer changes (at most 8 passes), so a double or triple encoded `%252B62...`
 * reads as `+62...` too. Pure; the one decoder of `carriesPhoneNumber` and `sanitizeEventLinks`.
 */
export function decodeUrlPart(value: string): string {
  const once = (text: string): string =>
    text.replace(PERCENT_ESCAPE, (escape) => {
      if (escape.charCodeAt(1) < 0x38) {
        return String.fromCharCode(Number.parseInt(escape.slice(1), 16)); // %00 to %7F: one ASCII character
      }
      try {
        return decodeURIComponent(escape);
      } catch {
        return escape; // a malformed high-byte run: it stays as written, the rest of the text is still decoded
      }
    });
  let decoded = value;
  for (let pass = 0; pass < MAX_DECODE_PASSES; pass += 1) {
    const next = once(decoded);
    if (next === decoded) {
      break;
    }
    decoded = next;
  }
  return decoded;
}

const lowerDecoded = (value: string): string => decodeUrlPart(value).toLowerCase();

/**
 * Strips trailing dots in one linear pass (a regex such as `/\.+$/` retries from every dot of a long run and is quadratic). Story 12.10:
 * the one implementation, shared by `carriesPhoneNumber` and the outbound link policy's host comparison.
 */
export function stripTrailingDots(host: string): string {
  let end = host.length;
  while (end > 0 && host.charCodeAt(end - 1) === 0x2e) {
    end -= 1;
  }
  return end === host.length ? host : host.slice(0, end);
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
  const host = stripTrailingDots(rawHost.toLowerCase());
  // Repeated slashes collapse (`//send` is `/send` to a server), after decoding so that `%2F` cannot hide one.
  const pathname = lowerDecoded(rawPathname).replace(/\/{2,}/g, '/');
  if (WHATSAPP_NUMBER_HOSTS.some((candidate) => isHostOrSubdomain(host, candidate))) {
    return true;
  }
  // `whatsapp.com/send` and `web.whatsapp.com/send`; `chat.whatsapp.com/<code>` (a group invite, no number) is not dropped.
  return isHostOrSubdomain(host, 'whatsapp.com') && (pathname === '/send' || pathname.startsWith('/send/'));
}
