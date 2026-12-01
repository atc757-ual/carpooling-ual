import { DestroyRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { confirmCodeResent, createCodeResend } from './code-resend.util';

describe('createCodeResend', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('blocks «Reenviar código» during the minute of wait and while sending', () => {
    const isSubmitting = signal(false);
    const resend = TestBed.runInInjectionContext(() =>
      createCodeResend(isSubmitting, TestBed.inject(DestroyRef)),
    );
    // Las pantallas la arrancan al abrirse
    resend.countdown.restart();

    expect(resend.time()).toBe('01:00');
    expect(resend.isBlocked()).toBe(true);

    vi.advanceTimersByTime(60_000);
    expect(resend.time()).toBe('00:00');
    expect(resend.isBlocked()).toBe(false);

    isSubmitting.set(true);
    expect(resend.isBlocked()).toBe(true);
  });
});

describe('confirmCodeResent', () => {
  it('shows the notice and moves the focus to the first box', () => {
    const toast = { showSuccess: vi.fn() };
    const codeInput = { focusFirst: vi.fn() };

    confirmCodeResent(toast, 'Te hemos enviado un código nuevo.', codeInput);

    expect(toast.showSuccess).toHaveBeenCalledWith('Te hemos enviado un código nuevo.');
    expect(codeInput.focusFirst).toHaveBeenCalled();
  });

  it('still shows the notice without the code boxes', () => {
    const toast = { showSuccess: vi.fn() };

    confirmCodeResent(toast, 'Te hemos enviado un código nuevo.', undefined);

    expect(toast.showSuccess).toHaveBeenCalled();
  });
});
