import { vi } from 'vitest';
import { whenIonicReady } from './ionic-ready.util';

describe('whenIonicReady', () => {
  afterEach(() => vi.useRealTimers());

  it('resolves at once when Ionic has already drawn the component', async () => {
    const element = document.createElement('div');
    element.classList.add('hydrated');

    await expect(whenIonicReady(element)).resolves.toBeUndefined();
  });

  it('waits until Ionic draws it', async () => {
    vi.useFakeTimers();
    const element = document.createElement('div');
    let isReady = false;
    void whenIonicReady(element).then(() => (isReady = true));

    await vi.advanceTimersByTimeAsync(100);
    expect(isReady).toBe(false);
    element.classList.add('hydrated');
    await vi.advanceTimersByTimeAsync(20);

    expect(isReady).toBe(true);
  });

  it('gives up after a second, so nobody waits forever', async () => {
    vi.useFakeTimers();
    let isReady = false;
    void whenIonicReady(document.createElement('div')).then(() => (isReady = true));

    await vi.advanceTimersByTimeAsync(1000);

    expect(isReady).toBe(true);
  });
});
