import { computed, DestroyRef, Signal } from '@angular/core';
import { Countdown, createCountdown, formatMinutesSeconds } from './countdown.util';

// La espera para reenviar es la del backend (RESEND_COOLDOWN_SECONDS)
const RESEND_WAIT_SECONDS = 60;

export interface CodeResend {
  countdown: Countdown;
  // «01:00», para «Reenviar código en 01:00»
  time: Signal<string>;
  // Mientras corre la espera (o se está enviando), «Reenviar código» no hace
  // nada, pero no se desactiva: sigue en el orden del teclado y el lector lee
  // su texto con el tiempo que falta («Reenviar código en 0:45»)
  isBlocked: Signal<boolean>;
}

// «Reenviar código» de las pantallas del código (verificar el correo y
// recuperar la contraseña): la cuenta atrás y cuándo se puede pulsar
export function createCodeResend(
  isSubmitting: Signal<boolean>,
  destroyRef: DestroyRef,
): CodeResend {
  const countdown = createCountdown(RESEND_WAIT_SECONDS, destroyRef);
  return {
    countdown,
    time: computed(() => formatMinutesSeconds(countdown.seconds())),
    isBlocked: computed(() => countdown.seconds() > 0 || isSubmitting()),
  };
}

interface CodeResentNotice {
  showSuccess: (message: string) => unknown;
}

interface FirstBoxFocus {
  focusFirst: () => void;
}

// Tras reenviar: la confirmación en un aviso (lo anuncia el lector) y el foco
// a la primera casilla, donde sigue la tarea
export function confirmCodeResent(
  toast: CodeResentNotice,
  message: string,
  codeInput: FirstBoxFocus | undefined,
): void {
  void toast.showSuccess(message);
  codeInput?.focusFirst();
}
