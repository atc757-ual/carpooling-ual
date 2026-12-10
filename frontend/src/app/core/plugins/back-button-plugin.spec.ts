import { DestroyRef, DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Capacitor } from '@capacitor/core';
import { Mock, vi } from 'vitest';
import { BACK_PRIORITY, BackButtonPlugin, TrackedOutlet } from './back-button-plugin';

type Handler = (processNextHandler: () => void) => void | Promise<void>;

describe('BackButtonPlugin', () => {
  let target: EventTarget;
  let plugin: BackButtonPlugin;
  let exitApp: Mock<() => Promise<void>>;
  let pop: Mock<() => void>;

  function start(isNative: boolean): void {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(isNative);
    target = new EventTarget();
    TestBed.configureTestingModule({
      providers: [{ provide: DOCUMENT, useValue: target }],
    });
    plugin = TestBed.inject(BackButtonPlugin);
    exitApp = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    vi.spyOn(plugin, 'exitApp').mockImplementation(exitApp);
    plugin.exitAtRoot();
    // Lo que hace NavController de Ionic Angular (prioridad 0): vuelve atrás
    // y pasa siempre la pulsación al siguiente, sin esperar a saber si pudo
    pop = vi.fn<() => void>();
    target.addEventListener('ionBackButton', (event) => {
      const { detail } = event as CustomEvent<{ register: (p: number, h: Handler) => void }>;
      detail.register(0, (processNextHandler) => {
        pop();
        processNextHandler();
      });
    });
  }

  // Lo que hace Ionic al pulsar el botón atrás (hardware-back-button.ts): cada
  // uno se apunta con su prioridad; se llama al de la más alta y, si este pasa
  // la pulsación, al siguiente. Devuelve las prioridades apuntadas
  function pressBack(): number[] {
    let handlers: { priority: number; handler: Handler }[] = [];
    target.dispatchEvent(
      new CustomEvent('ionBackButton', {
        detail: {
          register: (priority: number, handler: Handler) => handlers.push({ priority, handler }),
        },
      }),
    );
    const priorities = handlers.map(({ priority }) => priority);
    const processHandlers = (): void => {
      if (handlers.length === 0) {
        return;
      }
      const selected = handlers.reduce((best, next) =>
        next.priority >= best.priority ? next : best,
      );
      handlers = handlers.filter((handler) => handler !== selected);
      void selected.handler(processHandlers);
    };
    processHandlers();
    return priorities;
  }

  function track(canGoBack: boolean): TrackedOutlet {
    const outlet = { canGoBack: vi.fn().mockReturnValue(canGoBack) };
    plugin.trackOutlet(outlet, TestBed.inject(DestroyRef));
    return outlet;
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('decides before the Ionic pages and after the open windows', () => {
    start(true);

    expect(pressBack()).toEqual([BACK_PRIORITY, 0]);
    expect(BACK_PRIORITY).toBeGreaterThan(0);
    expect(BACK_PRIORITY).toBeLessThan(99);
  });

  it('goes back without leaving the app when a screen can go back', () => {
    start(true);
    track(false);
    track(true);

    pressBack();

    expect(pop).toHaveBeenCalledTimes(1);
    expect(exitApp).not.toHaveBeenCalled();
  });

  it('leaves the app when no screen can go back', () => {
    start(true);
    track(false);

    pressBack();

    expect(exitApp).toHaveBeenCalledTimes(1);
    expect(pop).not.toHaveBeenCalled();
  });

  it('forgets an outlet once it is destroyed', () => {
    start(true);
    const outlet = { canGoBack: vi.fn().mockReturnValue(true) };
    const onDestroy: (() => void)[] = [];
    plugin.trackOutlet(outlet, {
      onDestroy: (callback: () => void) => onDestroy.push(callback),
    } as unknown as DestroyRef);

    onDestroy.forEach((callback) => callback());

    expect(plugin.canGoBack()).toBe(false);
  });

  it('does nothing on the web', () => {
    start(false);

    expect(pressBack()).toEqual([0]);
    expect(exitApp).not.toHaveBeenCalled();
  });
});
