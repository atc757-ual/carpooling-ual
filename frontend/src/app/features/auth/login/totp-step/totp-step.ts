import {
  afterNextRender,
  Component,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { IonButton, IonInput, IonSpinner } from '@ionic/angular';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ApiError } from '../../../../core/models/api-error.model';
import { RECOVERY_CODE_PATTERN, TotpLoginCode } from '../../../../core/models/totp.model';
import { AuthService } from '../../../../core/services/auth/auth.service';
import { ToastService } from '../../../../core/services/ui/toast.service';
import { CodeInput } from '../../../../shared/components/ui/code-input/code-input';
import { getAuthErrorMessage } from '../../../../shared/utils/auth-error-message.util';
import { focusStatic } from '../../../../shared/utils/lost-focus.util';

// Con estos errores no sirve seguir probando: se vuelve a la contraseña
const RESTART_CODES: ReadonlySet<string> = new Set([
  'TOTP_CHALLENGE_EXPIRED',
  'TOO_MANY_LOGIN_ATTEMPTS',
  'ACCOUNT_DISABLED',
]);

// Segundo paso del login de un administrador con doble factor: el código de su
// app autenticadora o, sin el móvil, uno de recuperación
@Component({
  selector: 'app-totp-step',
  imports: [ReactiveFormsModule, IonButton, IonInput, IonSpinner, CodeInput, TranslocoPipe],
  templateUrl: './totp-step.html',
  styleUrls: ['../../auth-form.scss', './totp-step.scss'],
})
export class TotpStep {
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly transloco = inject(TranslocoService);

  // La sesión ya está abierta
  readonly verified = output<void>();
  // Vuelve al correo y la contraseña
  readonly cancelled = output<void>();

  private readonly fb = inject(NonNullableFormBuilder);
  readonly code = this.fb.control('', [Validators.required, Validators.pattern(/^\d{6}$/)]);
  // «ABCDE-FGHIJ»: en minúsculas o sin guion también vale, lo arregla la API
  readonly recoveryCode = this.fb.control('', [
    Validators.required,
    Validators.pattern(RECOVERY_CODE_PATTERN),
  ]);
  readonly isRecovery = signal(false);
  readonly isSubmitting = signal(false);

  private readonly codeInput = viewChild(CodeInput);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  constructor() {
    // El botón «Entrar» ha desaparecido: el foco va al título y el lector lo lee
    afterNextRender(() => focusStatic(this.heading().nativeElement));
  }

  // Lo lanza el propio campo al completar las seis cifras
  async handleCode(): Promise<void> {
    if (this.code.valid) {
      await this.submit({ code: this.code.value });
    }
  }

  async handleRecoveryCode(): Promise<void> {
    if (this.recoveryCode.invalid) {
      this.recoveryCode.markAsTouched();
      return;
    }
    await this.submit({ recoveryCode: this.recoveryCode.value.trim() });
  }

  toggleRecovery(): void {
    this.isRecovery.update((isRecovery) => !isRecovery);
    this.code.reset();
    this.recoveryCode.reset();
    // El título cambia: el lector anuncia qué se pide ahora
    setTimeout(() => focusStatic(this.heading().nativeElement));
  }

  handleCancel(): void {
    this.auth.cancelTotpLogin();
    this.cancelled.emit();
  }

  private async submit(code: TotpLoginCode): Promise<void> {
    if (this.isSubmitting()) {
      return;
    }
    this.isSubmitting.set(true);
    try {
      await this.auth.completeTotpLogin(code);
      this.verified.emit();
    } catch (error) {
      const apiError = ApiError.fromHttpError(error);
      void this.toast.showError(
        'recoveryCode' in code && apiError.code === 'INVALID_TOTP_CODE'
          ? this.transloco.translate('auth.totp.recoveryInvalid')
          : getAuthErrorMessage(apiError, this.transloco),
      );
      if (RESTART_CODES.has(apiError.code)) {
        this.handleCancel();
        return;
      }
      this.code.reset();
      this.codeInput()?.shake();
    } finally {
      this.isSubmitting.set(false);
    }
  }
}
