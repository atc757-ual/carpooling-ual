import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  inject,
  Injector,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { IonButton, IonInput, IonSpinner } from '@ionic/angular';
import { ApiError } from '../../../../core/models/api-error.model';
import { TotpEnrollment } from '../../../../core/models/totp.model';
import { FileSavePlugin } from '../../../../core/plugins/file-save-plugin';
import { TotpService } from '../../../../core/services/auth/totp.service';
import { ToastService } from '../../../../core/services/ui/toast.service';
import { CodeInput } from '../../../../shared/components/ui/code-input/code-input';
import { StepIndicator } from '../../../../shared/components/ui/step-indicator/step-indicator';
import { confirmCodeResent, createCodeResend } from '../../../../shared/utils/code-resend.util';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { QrCode } from '../qr-code';

const STEPS = ['Correo', 'App', 'Códigos'];
type SetupView = 'starting' | 'password' | 'email' | 'app' | 'codes';
const STEP_OF_VIEW: Readonly<Record<SetupView, number>> = {
  starting: 1,
  password: 1,
  email: 1,
  app: 2,
  codes: 3,
};

// Activar el doble factor en tres pasos: el código enviado al correo, el QR con
// el primer código de la app y los códigos de recuperación, que solo se ven
// aquí. Si hace rato que entró, antes confirma la contraseña (quien encuentre la
// sesión abierta no puede poner su propio móvil); no cuenta como un paso
@Component({
  selector: 'app-totp-setup',
  imports: [ReactiveFormsModule, IonButton, IonInput, IonSpinner, CodeInput, QrCode, StepIndicator],
  templateUrl: './totp-setup.html',
  styleUrl: './totp-setup.scss',
})
export class TotpSetup implements OnInit {
  private readonly totp = inject(TotpService);
  private readonly files = inject(FileSavePlugin);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly stepIndicator = viewChild(StepIndicator);

  // Al ser obligatorio no se cancela: la salida la pone la pantalla
  readonly isCancellable = input(true);
  readonly cancelled = output<void>();
  readonly finished = output<void>();

  private readonly fb = inject(NonNullableFormBuilder);
  readonly password = this.fb.control('', [Validators.required]);
  readonly emailCode = this.fb.control('', [Validators.required, Validators.pattern(/^\d{6}$/)]);
  readonly code = this.fb.control('', [Validators.required, Validators.pattern(/^\d{6}$/)]);
  private readonly codeInput = viewChild(CodeInput);

  readonly enrollment = signal<TotpEnrollment | null>(null);
  readonly recoveryCodes = signal<string[]>([]);
  readonly isBusy = signal(false);
  readonly errorMessage = signal<string | null>(null);

  // La API pide la contraseña: no acaba de entrar
  readonly isPasswordNeeded = signal(false);
  readonly isCodeSent = signal(false);
  protected readonly resend = createCodeResend(this.isBusy, inject(DestroyRef));
  protected readonly steps = STEPS;
  readonly view = computed<SetupView>(() => {
    if (this.recoveryCodes().length > 0) {
      return 'codes';
    }
    if (this.enrollment()) {
      return 'app';
    }
    if (this.isCodeSent()) {
      return 'email';
    }
    return this.isPasswordNeeded() ? 'password' : 'starting';
  });
  readonly step = computed(() => STEP_OF_VIEW[this.view()]);
  // De cuatro en cuatro, para escribirla sin perderse
  readonly groupedSecret = computed(
    () =>
      this.enrollment()
        ?.secret.match(/.{1,4}/g)
        ?.join(' ') ?? '',
  );

  ngOnInit(): void {
    void this.sendCode();
  }

  async handleRetry(): Promise<void> {
    await this.sendCode();
    this.focusStep();
  }

  async handlePassword(): Promise<void> {
    if (this.password.invalid) {
      this.password.markAsTouched();
      return;
    }
    await this.sendCode();
    this.focusStep();
  }

  async handleResend(): Promise<void> {
    if (this.resend.isBlocked()) {
      return;
    }
    this.emailCode.reset();
    if ((await this.sendCode()) && this.isCodeSent()) {
      confirmCodeResent(this.toast, 'Código enviado.', this.codeInput());
    }
  }

  // Lo lanza el propio campo al completar las seis cifras
  async handleEmailCode(): Promise<void> {
    if (this.emailCode.invalid) {
      return;
    }
    const isValid = await this.run(async () => {
      this.enrollment.set(await this.totp.start(this.emailCode.value));
      this.password.reset();
    });
    if (!isValid) {
      this.emailCode.reset();
      this.codeInput()?.shake();
    }
  }

  // Lo lanza el propio campo al completar las seis cifras
  async handleCode(): Promise<void> {
    if (this.code.invalid) {
      return;
    }
    const isConfirmed = await this.run(async () => {
      this.recoveryCodes.set(await this.totp.confirm(this.code.value));
    });
    if (!isConfirmed) {
      this.code.reset();
      this.codeInput()?.shake();
    }
  }

  async handleDownload(): Promise<void> {
    await this.files.save({
      fileName: 'codigos-recuperacion-carpooling-ual.txt',
      content: [
        'Códigos de recuperación de Carpooling UAL',
        'Cada uno sirve una sola vez. Guárdalos fuera del móvil.',
        '',
        ...this.recoveryCodes(),
        '',
      ].join('\n'),
      mimeType: 'text/plain;charset=utf-8',
      shareTitle: 'Códigos de recuperación',
    });
    void this.toast.showSuccess('Códigos descargados.');
  }

  // Con la contraseña escrita, si la hay: se guarda hasta tener el QR, para poder
  // reenviar el código. Si entretanto la API la pide, se vuelve a ella
  private sendCode(): Promise<boolean> {
    return this.run(async () => {
      try {
        await this.totp.requestEmailCode(this.password.value || undefined);
        this.isCodeSent.set(true);
        this.resend.countdown.restart();
      } catch (error) {
        if (ApiError.fromHttpError(error).code !== 'PASSWORD_CONFIRMATION_REQUIRED') {
          throw error;
        }
        this.isCodeSent.set(false);
        this.isPasswordNeeded.set(true);
      }
    });
  }

  // El botón pulsado ha desaparecido y el paso sigue siendo el mismo, así que
  // el indicador no recoge el foco solo
  private focusStep(): void {
    afterNextRender(() => this.stepIndicator()?.focusCurrentIfLost(), { injector: this.injector });
  }

  private async run(task: () => Promise<void>): Promise<boolean> {
    if (this.isBusy()) {
      return false;
    }
    this.isBusy.set(true);
    this.errorMessage.set(null);
    try {
      await task();
      return true;
    } catch (error) {
      const apiError = ApiError.fromHttpError(error);
      this.errorMessage.set(
        // El mensaje del login habla también del correo, que aquí no se pide
        apiError.code === 'INVALID_CREDENTIALS'
          ? 'La contraseña no es correcta.'
          : getErrorMessage(apiError),
      );
      // Tras demasiados fallos el código se anula: se puede pedir otro ya
      if (apiError.code === 'TOO_MANY_ATTEMPTS') {
        this.resend.countdown.seconds.set(0);
      }
      return false;
    } finally {
      this.isBusy.set(false);
    }
  }
}
