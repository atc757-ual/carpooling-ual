import { TestBed } from '@angular/core/testing';
import { NavController } from '@ionic/angular';
import { vi } from 'vitest';
import {
  ContextSwitchService,
  COVER_MS,
  MAX_VISIBLE_MS,
  MIN_VISIBLE_MS,
} from './context-switch.service';

describe('ContextSwitchService', () => {
  const navigateForward = vi.fn();
  const navigateRoot = vi.fn();
  let service: ContextSwitchService;

  beforeEach(() => {
    vi.useFakeTimers();
    navigateForward.mockReset().mockResolvedValue(true);
    navigateRoot.mockReset().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [{ provide: NavController, useValue: { navigateForward, navigateRoot } }],
    });
    service = TestBed.inject(ContextSwitchService);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('covers the screen before opening the panel and uncovers it later', async () => {
    const done = service.switchTo('admin');
    expect(service.target()).toBe('admin');
    expect(navigateForward).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(COVER_MS);
    expect(navigateForward).toHaveBeenCalledWith('/admin');

    // Ya ha llegado, pero se mantiene un poco para que no parpadee
    await vi.advanceTimersByTimeAsync(MIN_VISIBLE_MS - COVER_MS - 1);
    expect(service.target()).toBe('admin');
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(service.target()).toBeNull();
  });

  it('goes back to the app', async () => {
    const done = service.switchTo('app');
    expect(service.target()).toBe('app');

    await vi.advanceTimersByTimeAsync(MIN_VISIBLE_MS);
    await done;
    expect(navigateRoot).toHaveBeenCalledWith('/tabs');
  });

  it('stays until the other part arrives', async () => {
    let arrive: (value: boolean) => void = () => undefined;
    navigateForward.mockReturnValue(new Promise<boolean>((resolve) => (arrive = resolve)));
    const done = service.switchTo('admin');

    await vi.advanceTimersByTimeAsync(MIN_VISIBLE_MS * 3);
    expect(service.target()).toBe('admin');
    arrive(true);
    await done;
    expect(service.target()).toBeNull();
  });

  it('does not leave the app covered if the other part never arrives', async () => {
    navigateForward.mockReturnValue(new Promise(() => undefined));
    const done = service.switchTo('admin');

    await vi.advanceTimersByTimeAsync(MAX_VISIBLE_MS);
    await done;
    expect(service.target()).toBeNull();
  });

  it('uncovers the screen if the navigation fails, without hiding the error', async () => {
    navigateForward.mockRejectedValue(new Error('chunk'));
    const failed = expect(service.switchTo('admin')).rejects.toThrow('chunk');

    await vi.advanceTimersByTimeAsync(COVER_MS);
    await failed;
    expect(service.target()).toBeNull();
  });

  it('ignores a second tap while it is switching', async () => {
    const done = service.switchTo('admin');
    await service.switchTo('app');
    await vi.advanceTimersByTimeAsync(MIN_VISIBLE_MS);
    await done;

    expect(navigateForward).toHaveBeenCalledTimes(1);
    expect(navigateRoot).not.toHaveBeenCalled();
  });
});
