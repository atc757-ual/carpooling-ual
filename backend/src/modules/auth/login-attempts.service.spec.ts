import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { TooManyLoginAttemptsError } from './errors/too-many-login-attempts.error';
import { LoginAttemptsService } from './login-attempts.service';

const EMAIL = 'ana@ual.es';

// El contador en la base de datos se prueba en test/auth.e2e-spec.ts
describe('LoginAttemptsService.guard', () => {
  const service = new LoginAttemptsService(
    {} as DataSource,
    { getOrThrow: () => 'test-only-secret' } as unknown as ConfigService,
  );
  const isLocked = jest.spyOn(service, 'isLocked');
  const recordFailure = jest.spyOn(service, 'recordFailure');
  const clear = jest.spyOn(service, 'clear');
  const wrongCode = new Error('wrong');
  const isFailure = (error: unknown): boolean => error === wrongCode;

  beforeEach(() => {
    jest.resetAllMocks();
    isLocked.mockResolvedValue(false);
    recordFailure.mockResolvedValue();
    clear.mockResolvedValue();
  });

  it('returns the result and resets the count', async () => {
    await expect(
      service.guard(EMAIL, { action: () => Promise.resolve(1), isFailure }),
    ).resolves.toBe(1);
    expect(clear).toHaveBeenCalledWith(EMAIL);
    expect(recordFailure).not.toHaveBeenCalled();
  });

  it('counts a failure and keeps its error', async () => {
    const action = jest.fn().mockRejectedValue(wrongCode);

    await expect(service.guard(EMAIL, { action, isFailure })).rejects.toBe(
      wrongCode,
    );
    expect(recordFailure).toHaveBeenCalledWith(EMAIL);
    expect(clear).not.toHaveBeenCalled();
  });

  it('does not count other errors', async () => {
    const action = jest.fn().mockRejectedValue(new Error('other'));

    await expect(service.guard(EMAIL, { action, isFailure })).rejects.toThrow(
      'other',
    );
    expect(recordFailure).not.toHaveBeenCalled();
  });

  it('does not even try when the email is locked', async () => {
    isLocked.mockResolvedValue(true);
    const action = jest.fn();

    await expect(
      service.guard(EMAIL, { action, isFailure }),
    ).rejects.toBeInstanceOf(TooManyLoginAttemptsError);
    expect(action).not.toHaveBeenCalled();
  });
});
