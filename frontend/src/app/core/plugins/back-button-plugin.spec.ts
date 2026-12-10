import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Capacitor } from '@capacitor/core';
import { vi } from 'vitest';
import { BackButtonPlugin, EXIT_PRIORITY } from './back-button-plugin';

describe('BackButtonPlugin', () => {
  let target: EventTarget;

  function start(isNative: boolean): ReturnType<typeof vi.fn> {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(isNative);
    target = new EventTarget();
    TestBed.configureTestingModule({
      providers: [{ provide: DOCUMENT, useValue: target }],
    });
    const plugin = TestBed.inject(BackButtonPlugin);
    const exitApp = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(plugin, 'exitApp').mockImplementation(exitApp);
    plugin.exitAtRoot();
    return exitApp;
  }

  // Lo que hace Ionic al pulsar el botón atrás: cada uno se apunta con su
  // prioridad y solo se llama al de la prioridad más alta
  function pressBack(): { priority: number; handler: () => void }[] {
    const handlers: { priority: number; handler: () => void }[] = [];
    target.dispatchEvent(
      new CustomEvent('ionBackButton', {
        detail: {
          register: (priority: number, handler: () => void) => handlers.push({ priority, handler }),
        },
      }),
    );
    return handlers;
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exits the app with the lowest priority, when nothing else goes back', () => {
    const exitApp = start(true);

    const handlers = pressBack();

    expect(handlers).toHaveLength(1);
    expect(handlers[0].priority).toBe(EXIT_PRIORITY);
    expect(EXIT_PRIORITY).toBeLessThan(0);
    handlers[0].handler();
    expect(exitApp).toHaveBeenCalledTimes(1);
  });

  it('does nothing on the web', () => {
    const exitApp = start(false);

    expect(pressBack()).toHaveLength(0);
    expect(exitApp).not.toHaveBeenCalled();
  });
});
