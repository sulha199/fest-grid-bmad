/**
 * Story 0.55 (Design Decision 5) -- every test that touches the database in the data-script work
 * calls this first. It refuses unless the host of `DATABASE_URL` is a loopback address or a unix
 * socket, so a test can never write to a remote (for example production) database by accident.
 * The error message never contains the connection string or any part of it.
 *
 * The check is on the host only. A tunnel to a remote database that listens on `localhost` therefore passes,
 * by design: the guard cannot see through it. An empty host means "use the socket default or the `PGHOST`
 * environment variable" (postgres.js reads it), so it counts as local only when `PGHOST` is unset or itself local.
 */
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/** True when `connectionString` names a loopback host or a unix-socket directory. Never throws. */
export function isLocalDatabaseUrl(connectionString: string | undefined, pgHost?: string): boolean {
  if (!connectionString) return false;
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    return false;
  }
  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') return false;
  // `?host=/var/run/postgresql` selects a socket directory whatever the authority says.
  const hostParam = url.searchParams.get('host');
  if (hostParam !== null) return hostParam.startsWith('/') || LOOPBACK_HOSTS.has(hostParam.toLowerCase());
  let host = url.hostname.toLowerCase();
  try {
    host = decodeURIComponent(host);
  } catch {
    return false;
  }
  // `postgres://%2Fvar%2Frun%2Fpostgresql/db` (percent-encoded socket path) and an empty host (socket default).
  if (host === '') return isLocalPgHost(pgHost);
  return host.startsWith('/') || LOOPBACK_HOSTS.has(host);
}

/** `PGHOST` unset or blank, a socket directory or a loopback address. */
function isLocalPgHost(pgHost: string | undefined): boolean {
  const value = pgHost?.trim().toLowerCase();
  if (!value) return true;
  return value.startsWith('/') || LOOPBACK_HOSTS.has(value);
}

export function assertLocalDatabase(env: Record<string, string | undefined> = process.env): void {
  if (!isLocalDatabaseUrl(env.DATABASE_URL, env.PGHOST)) {
    throw new Error('Refusing to run: DATABASE_URL is missing, unreadable or does not point at a local database (loopback host or unix socket).');
  }
}
