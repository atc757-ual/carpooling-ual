import { bestEffort } from './best-effort.util';

describe('bestEffort', () => {
  let reportError: ReturnType<typeof vi.fn<(error: unknown) => void>>;
  const original = globalThis.reportError;

  beforeEach(() => {
    reportError = vi.fn<(error: unknown) => void>();
    globalThis.reportError = reportError;
  });

  afterEach(() => {
    globalThis.reportError = original;
  });

  it('returns the value when the task succeeds', async () => {
    await expect(bestEffort(Promise.resolve('car-1'), null)).resolves.toBe('car-1');
    expect(reportError).not.toHaveBeenCalled();
  });

  it('returns the fallback and reports an unexpected failure', async () => {
    const failure = new Error('storage full');

    await expect(bestEffort(Promise.reject(failure), null)).resolves.toBeNull();
    expect(reportError).toHaveBeenCalledWith(failure);
  });

  it('stays quiet when the plugin does not exist on this platform', async () => {
    const missing = Object.assign(new Error('not implemented on web'), {
      code: 'UNIMPLEMENTED',
    });

    await expect(bestEffort(Promise.reject(missing), undefined)).resolves.toBeUndefined();
    expect(reportError).not.toHaveBeenCalled();
  });
});
