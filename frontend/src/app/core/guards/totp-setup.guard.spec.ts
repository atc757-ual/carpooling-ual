import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  provideRouter,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { AuthService } from '../services/auth/auth.service';
import { totpSetupGuard, totpSetupOnlyGuard } from './totp-setup.guard';

describe('TOTP setup guards', () => {
  const isTotpSetupRequired = signal(false);

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: { isTotpSetupRequired } }],
    });
  });

  function run(guard: CanActivateFn, url: string): unknown {
    const result = TestBed.runInInjectionContext(() =>
      guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
    );
    return result instanceof UrlTree ? TestBed.inject(Router).serializeUrl(result) : result;
  }

  it('sends to set it up before the panel, remembering the page', () => {
    isTotpSetupRequired.set(true);

    expect(run(totpSetupGuard, '/admin/users')).toBe('/protect-account?returnUrl=%2Fadmin%2Fusers');
    expect(run(totpSetupOnlyGuard, '/protect-account')).toBe(true);
  });

  it('lets into the panel when nothing is missing, and not into the setup', () => {
    isTotpSetupRequired.set(false);

    expect(run(totpSetupGuard, '/admin/users')).toBe(true);
    expect(run(totpSetupOnlyGuard, '/protect-account')).toBe('/admin');
  });
});
