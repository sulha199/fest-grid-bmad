/**
 * Whether a vendor record holds no post, so a mapper must skip it instead of storing it.
 *
 * A scraper returns an error item in place of a post (a private or empty profile, a deleted page), often carrying
 * only the URL it was asked for. An empty caption is valid (a flyer-only post has none), so the post schema cannot
 * tell the two apart. A record that holds a caption or media is never dropped here.
 */
export function isNonPostRecord(record: {
  postUrl: string;
  /** The vendor's error or warning marker, if it sent one. */
  vendorError?: unknown;
  /** True when the record has a caption, an image or a video. */
  hasPostData: boolean;
}): boolean {
  if (record.hasPostData) return false;
  return Boolean(record.vendorError) || isBareInstagramPage(record.postUrl);
}

// A post permalink has at least two path segments (`/p/<id>`, `/reel/<id>`); a profile page has one.
function isBareInstagramPage(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.hostname !== 'instagram.com' && parsed.hostname !== 'www.instagram.com') return false;
  return parsed.pathname.split('/').filter(Boolean).length < 2;
}
