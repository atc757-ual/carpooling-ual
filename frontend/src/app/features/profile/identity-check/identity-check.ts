import {
  afterNextRender,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { IonButton, IonIcon, IonSpinner } from '@ionic/angular';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { alertCircleOutline, mailOutline, shieldCheckmarkOutline } from 'ionicons/icons';
import { ApiError } from '../../../core/models/api-error.model';
import { CodeInput } from '../../../shared/components/ui/code-input/code-input';
import { confirmCodeResent } from '../../../shared/utils/code-resend.util';
import { createCountdown, formatMinutesSeconds } from '../../../shared/utils/countdown.util';
import { getErrorMessage } from '../../../shared/utils/error-message.util';
import { ToastService } from '../../../core/services/ui/toast.service';
import { applyOtpRateLimit } from '../../../shared/utils/otp-rate-limit.util';

// La espera para reenviar es la del backend (RESEND_COOLDOWN_SECONDS)
const RESEND_WAIT_SECONDS = 60;
const CODE_LENGTH = 6;

// Confirmar la identidad con un código de 6 dígitos al correo, igual al
// cambiar la contraseña y al eliminar la cuenta: 1) para qué es el código y
// «Enviar código»; 2) el código, que se comprueba solo al completarlo, con
// «Reenviar código» tras 60 s. Avisa con «verified» y el código correcto: el
// modal lo usa en su último paso (el código no se gasta al comprobarlo)
@Component({
  selector: 'app-identity-check',
  imports: [ReactiveFormsModule, IonButton, IonIcon, IonSpinner, TranslocoPipe, CodeInput],
  templateUrl: './identity-check.html',
  styleUrl: './identity-check.scss',
})
export class IdentityCheck {
  // Opcional: condiciones que hay que cumplir (tarjeta gris bajo el aviso),
  // con su título y una clave de traducción por condición
  readonly requirementsTitleKey = input<string | null>(null);
  readonly requirementKeys = input<readonly string[]>([]);
  readonly requestCode = input.required<() => Promise<void>>();
  readonly verifyCode = input.required<(code: string) => Promise<void>>();
  readonly verified = output<string>();

  readonly step = signal<'request' | 'code'>('request');
  readonly errorMessage = signal<string | null>(null);
  readonly isSending = signal(false);
  readonly isVerifying = signal(false);
  // Tras demasiados fallos el backend anula el código: hay que pedir otro
  readonly needsNewCode = signal(false);
  readonly isRateLimited = signal(false);

  readonly code = inject(NonNullableFormBuilder).control('', [
    Validators.required,
    Validators.minLength(CODE_LENGTH),
    Validators.maxLength(CODE_LENGTH),
  ]);

  private readonly toast = inject(ToastService);
  private readonly transloco = inject(TranslocoService);
  private readonly injector = inject(Injector);
  private readonly codeInput = viewChild(CodeInput);
  private readonly countdown = createCountdown(RESEND_WAIT_SECONDS, inject(DestroyRef), 0);
  readonly secondsToResend = this.countdown.seconds;
  readonly resendTime = computed(() => formatMinutesSeconds(this.secondsToResend()));

  private readonly unlockAfterRateLimit = effect(() => {
    if (this.isRateLimited() && this.secondsToResend() === 0) {
      this.isRateLimited.set(false);
      this.code.enable();
    }
  });

  protected readonly shieldIcon = shieldCheckmarkOutline;
  protected readonly mailIcon = mailOutline;
  protected readonly alertIcon = alertCircleOutline;

  constructor() {
    // Al corregir el código, el error anterior sobra
    this.code.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (!this.needsNewCode()) {
        this.errorMessage.set(null);
      }
    });
  }

  async handleSendCode(): Promise<void> {
    if (this.isSending() || this.secondsToResend() > 0) {
      return;
    }
    this.errorMessage.set(null);
    this.isSending.set(true);
    try {
      await this.requestCode()();
      this.code.reset();
      this.needsNewCode.set(false);
      this.countdown.restart();
      this.step.set('code');
      this.confirmSent();
    } catch (error) {
      const apiError = ApiError.fromHttpError(error);
      this.errorMessage.set(getErrorMessage(apiError));
      if (apiError.code === 'OTP_SEND_RATE_LIMITED') {
        applyOtpRateLimit(apiError, this.isRateLimited, this.code, this.countdown);
        void this.toast.showError(getErrorMessage(apiError));
      }
    } finally {
      this.isSending.set(false);
    }
  }

  // Enviado: el botón desaparece y el foco se perdería (WCAG 2.4.3). La
  // confirmación en un aviso (lo anuncia el lector; WCAG 4.1.3) y el foco a la
  // primera casilla, cuando ya están en la pantalla
  private confirmSent(): void {
    afterNextRender(
      () =>
        confirmCodeResent(
          this.toast,
          this.transloco.translate('profile.identity.codeSent'),
          this.codeInput(),
        ),
      { injector: this.injector },
    );
  }

  async handleVerify(): Promise<void> {
    const code = this.code.value;
    if (this.code.invalid || this.isVerifying() || this.needsNewCode()) {
      return;
    }
    this.errorMessage.set(null);
    this.isVerifying.set(true);
    try {
      await this.verifyCode()(code);
      this.verified.emit(code);
    } catch (error) {
      const apiError = ApiError.fromHttpError(error);
      this.errorMessage.set(getErrorMessage(apiError));
      if (apiError.code === 'TOO_MANY_ATTEMPTS') {
        this.needsNewCode.set(true);
        this.code.reset();
        this.secondsToResend.set(0);
      } else if (apiError.code === 'OTP_SEND_RATE_LIMITED') {
        applyOtpRateLimit(apiError, this.isRateLimited, this.code, this.countdown);
        void this.toast.showError(getErrorMessage(apiError));
      }
    } finally {
      this.isVerifying.set(false);
    }
  }
}
