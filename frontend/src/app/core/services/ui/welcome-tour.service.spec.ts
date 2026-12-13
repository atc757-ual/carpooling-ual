import { TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular';
import { Profile } from '../../models/user.model';
import { PreferencesPlugin } from '../../plugins/preferences-plugin';
import { AuthService } from '../auth/auth.service';
import { WelcomeTourService } from './welcome-tour.service';

describe('WelcomeTourService', () => {
  const stored = new Map<string, string>();
  let profiles: Profile[] = [];
  const present = vi.fn().mockResolvedValue(undefined);
  const onDidDismiss = vi.fn().mockResolvedValue({ role: 'done' });
  const create = vi.fn().mockResolvedValue({ present, onDidDismiss });
  let service: WelcomeTourService;

  beforeEach(() => {
    vi.clearAllMocks();
    stored.clear();
    profiles = ['passenger'];
    TestBed.configureTestingModule({
      providers: [
        {
          provide: PreferencesPlugin,
          useValue: {
            get: (key: string) => Promise.resolve(stored.get(key) ?? null),
            set: (key: string, value: string) => Promise.resolve(void stored.set(key, value)),
          },
        },
        { provide: ModalController, useValue: { create } },
        {
          provide: AuthService,
          useValue: { hasProfile: (profile: Profile) => profiles.includes(profile) },
        },
      ],
    });
    service = TestBed.inject(WelcomeTourService);
  });

  it('shows the tour the first time, waits until it closes and remembers it', async () => {
    await service.offerOnEntry();

    expect(create).toHaveBeenCalledWith(expect.objectContaining({ backdropDismiss: false }));
    expect(present).toHaveBeenCalledTimes(1);
    expect(onDidDismiss).toHaveBeenCalledTimes(1);
    expect(stored.get('tour.shown')).toBe('true');
  });

  it('does not show it again on this device', async () => {
    stored.set('tour.shown', 'true');

    await service.offerOnEntry();

    expect(create).not.toHaveBeenCalled();
  });

  it('shows it to drivers too', async () => {
    profiles = ['driver'];

    await service.offerOnEntry();

    expect(present).toHaveBeenCalledTimes(1);
  });

  it('does not show it to admin-only accounts, nor marks it as seen', async () => {
    profiles = ['admin'];

    await service.offerOnEntry();

    expect(create).not.toHaveBeenCalled();
    expect(stored.has('tour.shown')).toBe(false);
  });

  it('shows it again on demand, even if it was seen', async () => {
    stored.set('tour.shown', 'true');

    await service.show();

    expect(present).toHaveBeenCalledTimes(1);
  });
});
