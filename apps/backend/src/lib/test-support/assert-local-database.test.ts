import test from 'node:test';
import * as assert from 'node:assert';
import { assertLocalDatabase, isLocalDatabaseUrl } from './assert-local-database.js';

test('isLocalDatabaseUrl accepts loopback hosts and unix sockets', () => {
  for (const url of [
    'postgres://u:p@localhost:5432/db',
    'postgresql://u:p@127.0.0.1/db',
    'postgres://u:p@[::1]:5432/db',
    'postgres://u:p@LOCALHOST/db',
    'postgres://u:p@%2Fvar%2Frun%2Fpostgresql/db',
  ]) {
    assert.strictEqual(isLocalDatabaseUrl(url), true, url.replace(/:[^:@/]*@/, ':***@'));
  }
});

test('isLocalDatabaseUrl refuses remote hosts, look-alikes, other schemes and garbage', () => {
  for (const url of [
    'postgres://u:p@db.example.com:5432/db',
    'postgres://u:p@10.0.0.5/db',
    'postgres://u:p@localhost.example.com/db',
    'postgres://u:p@127.0.0.1.example.com/db',
    'postgres://localhost:p@db.example.com/db',
    'postgres://u:p@db.example.com/db?host=db.example.com',
    // postgres.js ignores `?host=` and connects to the authority or PGHOST, so any URL carrying it is refused.
    'postgres://u:p@db.example.com/db?host=localhost',
    'postgres:///db?host=/var/run/postgresql',
    'postgres://u:p@localhost/db?host=localhost',
    'http://localhost/db',
    'not a url',
    '',
  ]) {
    assert.strictEqual(isLocalDatabaseUrl(url), false, 'a refused fixture was accepted');
  }
  assert.strictEqual(isLocalDatabaseUrl(undefined), false);
});

test('assertLocalDatabase throws without echoing any part of the connection string', () => {
  const secretHost = 'remote-host-marker.example.com';
  const secretPass = 'pw-marker-123';
  assert.throws(
    () => assertLocalDatabase({ DATABASE_URL: `postgres://user-marker:${secretPass}@${secretHost}:6543/db` }),
    (error: Error) => {
      assert.ok(!error.message.includes(secretHost));
      assert.ok(!error.message.includes(secretPass));
      assert.ok(!error.message.includes('user-marker'));
      return true;
    }
  );
  assert.throws(() => assertLocalDatabase({}), /local database/);
  assert.doesNotThrow(() => assertLocalDatabase({ DATABASE_URL: 'postgres://u:p@localhost:5432/db' }));
});

test('an empty host is local only when PGHOST is unset, blank or itself local (postgres.js falls back to PGHOST)', () => {
  const emptyHost = 'postgres:///db';
  for (const pgHost of [undefined, '', '  ', 'localhost', '127.0.0.1', '::1', '/var/run/postgresql']) {
    assert.strictEqual(isLocalDatabaseUrl(emptyHost, pgHost), true, `PGHOST ${pgHost === undefined ? 'unset' : 'local'}`);
    assert.doesNotThrow(() => assertLocalDatabase({ DATABASE_URL: emptyHost, PGHOST: pgHost }));
  }
  for (const pgHost of ['db.example.com', '10.0.0.5', 'localhost.example.com']) {
    assert.strictEqual(isLocalDatabaseUrl(emptyHost, pgHost), false, 'a remote PGHOST was accepted');
    assert.throws(() => assertLocalDatabase({ DATABASE_URL: emptyHost, PGHOST: pgHost }), (error: Error) => {
      assert.ok(!error.message.includes(pgHost));
      return true;
    });
  }
  // A URL that names its own host ignores PGHOST (it is only the fallback).
  assert.strictEqual(isLocalDatabaseUrl('postgres://u:p@localhost/db', 'db.example.com'), true);
  assert.strictEqual(isLocalDatabaseUrl('postgres://u:p@db.example.com/db', 'localhost'), false);
});

test('hostaddr and service (URL parameters or environment) that could retarget a loopback-looking URL are refused', () => {
  assert.strictEqual(isLocalDatabaseUrl('postgres://u:p@localhost/db?hostaddr=10.0.0.5'), false);
  assert.strictEqual(isLocalDatabaseUrl('postgres://u:p@localhost/db?service=prod'), false);
  assert.throws(() => assertLocalDatabase({ DATABASE_URL: 'postgres://u:p@localhost/db', PGHOSTADDR: '10.0.0.5' }), /local database/);
  assert.throws(() => assertLocalDatabase({ DATABASE_URL: 'postgres://u:p@localhost/db', PGSERVICE: 'prod' }), /local database/);
  assert.doesNotThrow(() => assertLocalDatabase({ DATABASE_URL: 'postgres://u:p@localhost/db', PGHOSTADDR: '', PGSERVICE: ' ' }));
});
