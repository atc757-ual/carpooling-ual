import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController, provideIonicAngular } from '@ionic/angular';
import { provideTestingTransloco } from '../../../../core/i18n/testing-transloco';
import { AuthService } from '../../../../core/services/auth/auth.service';
import { OfflineSessionModal, SESSION_ENDED, SESSION_RESTORED } from './offline-session-modal';

describe('OfflineSessionModal', () => {
  let fixture: ComponentFixture<OfflineSessionModal>;
  const isLoggedIn = signal(false);
  const isSessionUnreachable = signal(true);
  // Lo que pasa al reintentar: la sesión vuelve, sigue sin servidor o ya no vale
  let outcome: 'restored' | 'offline' | 'ended' = 'offline';
  const restoreSession = vi.fn(() => {
    isLoggedIn.set(outcome === 'restored');
    isSessionUnreachable.set(outcome === 'offline');
    return Promise.resolve();
  });
  const dismiss = vi.fn().mockResolvedValue(true);

  beforeEach(() => {
    outcome = 'offline';
    isLoggedIn.set(false);
    isSessionUnreachable.set(true);
    restoreSession.mockClear();
    dismiss.mockClear();
    TestBed.configureTestingModule({
      imports: [OfflineSessionModal],
      providers: [
        provideIonicAngular(),
        provideTestingTransloco(),
        { provide: AuthService, useValue: { isLoggedIn, isSessionUnreachable, restoreSession } },
        { provide: ModalController, useValue: { dismiss } },
      ],
    });
    fixture = TestBed.createComponent(OfflineSessionModal);
    fixture.detectChanges();
  });

  function root(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('says the session is still open and offers to try again', () => {
    expect(root().querySelector('h2')?.textContent).toContain('Sin conexión con el servidor');
    expect(root().textContent).toContain('Tu sesión sigue abierta');
    expect(root().querySelector('ion-button')?.textContent).toContain('Reintentar');
  });

  it('closes when the session is back', async () => {
    outcome = 'restored';

    await fixture.componentInstance.handleRetry();

    expect(dismiss).toHaveBeenCalledWith(null, SESSION_RESTORED);
  });

  it('closes when the saved session is no longer valid', async () => {
    outcome = 'ended';

    await fixture.componentInstance.handleRetry();

    expect(dismiss).toHaveBeenCalledWith(null, SESSION_ENDED);
  });

  it('stays open and says so when there is still no connection', async () => {
    await fixture.componentInstance.handleRetry();
    fixture.detectChanges();

    expect(dismiss).not.toHaveBeenCalled();
    expect(root().querySelector('output')?.textContent).toContain('Sigue sin conexión');
  });

  it('tries again by itself when the connection comes back', () => {
    globalThis.dispatchEvent(new Event('online'));

    expect(restoreSession).toHaveBeenCalledTimes(1);
  });

  it('ignores a second try while one is running', () => {
    void fixture.componentInstance.handleRetry();
    void fixture.componentInstance.handleRetry();

    expect(restoreSession).toHaveBeenCalledTimes(1);
  });
});
