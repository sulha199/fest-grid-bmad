import { describe, it, expect } from 'vitest';
import { ClientError } from 'graphql-request';
import { readScoutFilterError } from './scout-filter-error';

const clientError = (extensions: Record<string, unknown>, message = 'boom') =>
  new ClientError({ status: 200, errors: [{ message, extensions }] } as never, { query: 'x' });

describe('readScoutFilterError', () => {
  it('reads a cap refusal with its number', () => {
    expect(readScoutFilterError(clientError({ code: 'SCOUT_FILTER_CAP_REACHED', cap: 3, activeCount: 3 }))).toEqual({ kind: 'cap', cap: 3 });
  });
  it('a cap refusal without a numeric cap keeps null', () => {
    expect(readScoutFilterError(clientError({ code: 'SCOUT_FILTER_CAP_REACHED', cap: 'x' }))).toEqual({ kind: 'cap', cap: null });
  });
  it('reads BAD_USER_INPUT issues and ignores unknown ones', () => {
    expect(readScoutFilterError(clientError({ code: 'BAD_USER_INPUT', issues: ['KEYWORD_INVALID', 'SOMETHING_NEW', 7] }))).toEqual({
      kind: 'invalid',
      issues: ['KEYWORD_INVALID'],
    });
  });
  it('BAD_USER_INPUT with no known issue is generic', () => {
    expect(readScoutFilterError(clientError({ code: 'BAD_USER_INPUT', issues: ['NEW_ONE'] }))).toEqual({ kind: 'generic' });
    expect(readScoutFilterError(clientError({ code: 'BAD_USER_INPUT' }))).toEqual({ kind: 'generic' });
  });
  it('NOT_FOUND with LOCATION_NOT_FOUND is location-gone, without it not-found', () => {
    expect(readScoutFilterError(clientError({ code: 'NOT_FOUND', issues: ['LOCATION_NOT_FOUND'] }))).toEqual({ kind: 'location-gone' });
    expect(readScoutFilterError(clientError({ code: 'NOT_FOUND' }))).toEqual({ kind: 'not-found' });
  });
  it('INVALID_STATE_TRANSITION is its own kind', () => {
    expect(readScoutFilterError(clientError({ code: 'INVALID_STATE_TRANSITION' }))).toEqual({ kind: 'invalid-state' });
  });
  it('anything else is generic and keeps no message', () => {
    expect(readScoutFilterError(clientError({ code: 'INTERNAL' }, 'keyword jazz failed'))).toEqual({ kind: 'generic' });
    expect(readScoutFilterError(new Error('network'))).toEqual({ kind: 'generic' });
    expect(readScoutFilterError(null)).toEqual({ kind: 'generic' });
    expect(readScoutFilterError({ response: { errors: [] } })).toEqual({ kind: 'generic' });
  });
});
