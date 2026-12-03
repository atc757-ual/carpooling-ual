import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  GuardResult,
  MaybeAsync,
  provideRouter,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { Profile } from '../models/user.model';
import { AuthService } from '../services/auth/auth.service';
import { SessionGateService } from '../services/auth/session-gate.service';

// Ayuda para los tests de los guards: una sesión simulada y la ejecución del
// guard, que devuelve true o la URL a la que redirige. Con loseServer, la
// sesión guardada no se puede comprobar y la ventana «Sin conexión» (simulada)
// acaba recuperándola o no
export function setUpGuardTest(): {
  logIn: (...profiles: Profile[]) => void;
  loseServer: (isRestored: boolean) => void;
  run: (guard: CanActivateFn, url?: string) => boolean | string;
  runAsync: (guard: CanActivateFn, url?: string) => Promise<boolean | string>;
} {
  const isLoggedIn = signal(false);
  const isSessionUnreachable = signal(false);
  let profiles: Profile[] = [];
  let restores = false;

  const gate = {
    waitForSession: () => {
      isSessionUnreachable.set(false);
      isLoggedIn.set(restores);
      return Promise.resolve(restores);
    },
  };

  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: AuthService,
        useValue: {
          isLoggedIn,
          isSessionUnreachable,
          hasProfile: (profile: Profile) => profiles.includes(profile),
        },
      },
      { provide: SessionGateService, useValue: gate },
    ],
  });

  const serialize = (result: GuardResult): boolean | string =>
    result instanceof UrlTree ? TestBed.inject(Router).serializeUrl(result) : (result as boolean);
  const call = (guard: CanActivateFn, url: string): MaybeAsync<GuardResult> =>
    TestBed.runInInjectionContext(() =>
      guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
    );

  return {
    logIn: (...userProfiles) => {
      isLoggedIn.set(true);
      profiles = userProfiles;
    },
    loseServer: (isRestored) => {
      isSessionUnreachable.set(true);
      restores = isRestored;
    },
    run: (guard, url = '/trips/new') => serialize(call(guard, url) as GuardResult),
    runAsync: async (guard, url = '/trips/new') =>
      serialize(await (call(guard, url) as Promise<GuardResult>)),
  };
}
