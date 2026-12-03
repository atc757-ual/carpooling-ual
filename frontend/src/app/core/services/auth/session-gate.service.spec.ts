import { TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular';
import {
  SESSION_ENDED,
  SESSION_RESTORED,
} from '../../../shared/components/modals/offline-session-modal/offline-session-modal';
import { SessionGateService } from './session-gate.service';

describe('SessionGateService', () => {
  let role: string;
  const create = vi.fn();

  beforeEach(() => {
    create.mockReset().mockImplementation(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onDidDismiss: () => Promise.resolve({ role }),
      }),
    );
    TestBed.configureTestingModule({
      providers: [{ provide: ModalController, useValue: { create } }],
    });
  });

  it('opens one full-screen window for every guard waiting, until the session is back', async () => {
    role = SESSION_RESTORED;
    const gate = TestBed.inject(SessionGateService);

    const results = await Promise.all([gate.waitForSession(), gate.waitForSession()]);

    expect(results).toEqual([true, true]);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toMatchObject({
      cssClass: 'offline-dialog',
      backdropDismiss: false,
    });
  });

  it('answers no session when it is no longer valid', async () => {
    role = SESSION_ENDED;

    expect(await TestBed.inject(SessionGateService).waitForSession()).toBe(false);
  });

  it('only lets the window close once the session is known', async () => {
    role = SESSION_RESTORED;
    await TestBed.inject(SessionGateService).waitForSession();
    const { canDismiss } = create.mock.calls[0][0] as {
      canDismiss: (data: unknown, role?: string) => Promise<boolean>;
    };

    expect(await canDismiss(null, 'backdrop')).toBe(false);
    expect(await canDismiss(null, SESSION_RESTORED)).toBe(true);
    expect(await canDismiss(null, SESSION_ENDED)).toBe(true);
  });
});
