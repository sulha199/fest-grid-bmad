const BEGIN_LINE = '-----BEGIN PRIVATE KEY-----';
const END_LINE = '-----END PRIVATE KEY-----';
const PEM_LINE_LENGTH = 64;

/**
 * Turns a stored private key into the PEM text `cert()` parses. The value reaches the Lambda as one line: a service account's
 * `private_key` keeps its line breaks as the two characters `\n`, and production's secret holds only the base64 body of it, without
 * the BEGIN and END lines (no push was ever sent, 2026-12-30). A Firebase service account key is always PKCS#8 (`PRIVATE KEY`), so
 * missing lines are added; a value that already has a BEGIN line is only unfolded. A value that is not a key stays unparseable and
 * `cert()` refuses it. Never log the input or the result.
 */
export function normalizePrivateKey(value: string): string {
  const unfolded = value.trim().replace(/^"|"$/g, '').replace(/\\r/g, '').replace(/\\n/g, '\n').replace(/\r/g, '').trim();
  if (unfolded.includes('-----BEGIN')) return `${unfolded}\n`;

  const body = unfolded.replace(/\s+/g, '');
  const lines: string[] = [];
  for (let start = 0; start < body.length; start += PEM_LINE_LENGTH) lines.push(body.slice(start, start + PEM_LINE_LENGTH));
  return [BEGIN_LINE, ...lines, END_LINE, ''].join('\n');
}
