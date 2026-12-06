import { HttpErrorResponse } from '@angular/common/http';
import { signal, ResourceRef } from '@angular/core';
import { isGone, lastGoodValue } from './live-trip-connection.util';

// Lo que hace falta de un resource: su valor, si lo tiene, y su error
function fakeResource<T>(): {
  resource: ResourceRef<T | undefined>;
  succeed: (value: T) => void;
  fail: (error: unknown) => void;
  load: () => void;
} {
  const value = signal<T | undefined>(undefined);
  const error = signal<unknown>(undefined);
  const resource = {
    hasValue: () => value() !== undefined && error() === undefined,
    value: () => value(),
    error: () => error(),
  } as unknown as ResourceRef<T | undefined>;
  return {
    resource,
    succeed: (next) => {
      error.set(undefined);
      value.set(next);
    },
    fail: (next) => error.set(next),
    load: () => {
      error.set(undefined);
      value.set(undefined);
    },
  };
}

describe('lastGoodValue', () => {
  it('keeps the last good value while a refresh fails', () => {
    const trip = fakeResource<string>();
    const shown = lastGoodValue(trip.resource);

    trip.succeed('viaje 1');
    expect(shown()).toBe('viaje 1');

    trip.fail(new HttpErrorResponse({ status: 0 }));
    expect(shown()).toBe('viaje 1');

    trip.succeed('viaje 1, más cerca');
    expect(shown()).toBe('viaje 1, más cerca');
  });

  it('forgets it while another one loads', () => {
    const trip = fakeResource<string>();
    const shown = lastGoodValue(trip.resource);
    trip.succeed('viaje 1');

    trip.load();

    expect(shown()).toBeNull();
  });

  it('has nothing when the first load fails', () => {
    const trip = fakeResource<string>();
    const shown = lastGoodValue(trip.resource);

    trip.fail(new HttpErrorResponse({ status: 0 }));

    expect(shown()).toBeNull();
  });
});

describe('isGone', () => {
  it('is gone when the trip does not exist or is not yours', () => {
    expect(isGone(new HttpErrorResponse({ status: 404 }))).toBe(true);
    expect(isGone(new HttpErrorResponse({ status: 403 }))).toBe(true);
  });

  it('is the connection otherwise, or nothing without an error', () => {
    expect(isGone(new HttpErrorResponse({ status: 0 }))).toBe(false);
    expect(isGone(new HttpErrorResponse({ status: 502 }))).toBe(false);
    expect(isGone(undefined)).toBe(false);
  });
});
