import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { IonButton, IonCard, IonInput, IonSkeletonText } from '@ionic/angular';
import { TOTP_REQUIRED_PATH } from '../../../core/guards/redirect-paths';
import { dateTimeFormat } from '../../../core/i18n/app-locale';
import { ApiError } from '../../../core/models/api-error.model';
import { RECOVERY_CODE_PATTERN, TotpLoginCode, TotpStatus } from '../../../core/models/totp.model';
import { AuthService } from '../../../core/services/auth/auth.service';
import { TotpService } from '../../../core/services/auth/totp.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import { AdminSectionTabs } from '../../../shared/components/layout/admin-section-tabs/admin-section-tabs';
import { CodeInput } from '../../../shared/components/ui/code-input/code-input';
import { HeadingContent } from '../../../shared/directives/heading-content.directive';
import { getErrorMessage } from '../../../shared/utils/error-message.util';
import { focusStatic } from '../../../shared/utils/lost-focus.util';
import { CONFIGURATION_TABS } from '../admin-sections';
import { TotpSetup } from './totp-setup/totp-setup';

type SecurityView = 'status' | 'setup' | 'disable';

// «Activado el 12 dic 2026. Te quedan 8 códigos de recuperación.»
export function totpStatusText({ enabledAt, recoveryCodesLeft }: TotpStatus): string {
  const day = enabledAt
    ? dateTimeFormat({ day: 'numeric', month: 'short', year: 'numeric' }).format(
        new Date(enabledAt),
      )
    : '';
  const left =
    recoveryCodesLeft === 1
      ? 'Te queda 1 código de recuperación.'
      : `Te quedan ${recoveryCodesLeft} códigos de recuperación.`;
  return `Activado el ${day}. ${left}`;
}

// Seguridad de mi cuenta de administrador: el doble factor. Si es obligatorio
// (en el servidor) no se quita, se cambia de móvil. A diferencia de Ajustes,
// solo afecta a quien lo cambia
@Component({
  selector: 'app-admin-security-page',
  imports: [
    ReactiveFormsModule,
    AdminSectionTabs,
    CodeInput,
    HeadingContent,
    IonButton,
    IonCard,
    IonInput,
    IonSkeletonText,
    TotpSetup,
  ],
  templateUrl: './admin-security.page.html',
  styleUrl: './admin-security.page.scss',
})
export class AdminSecurityPage {
  private readonly totp = inject(TotpService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly title = viewChild<ElementRef<HTMLElement>>('title');

  protected readonly sectionTabs = CONFIGURATION_TABS;
  // El suyo no se restablece desde el panel: solo en el servidor
  readonly isPrincipalAdmin = computed(() => this.auth.currentUser()?.isPrincipalAdmin === true);
  readonly status = resource({ loader: () => this.totp.getStatus() });
  readonly loadError = computed(() => {
    const error = this.status.error();
    return error ? getErrorMessage(ApiError.fromHttpError(error)) : null;
  });
  readonly statusText = computed(() =>
    this.status.hasValue() ? totpStatusText(this.status.value()) : '',
  );

  readonly view = signal<SecurityView>('status');
  readonly isDisabling = signal(false);
  readonly disableError = signal<string | null>(null);
  readonly code = inject(NonNullableFormBuilder).control('', [
    Validators.required,
    Validators.pattern(/^\d{6}$/),
  ]);
  readonly recoveryCode = inject(NonNullableFormBuilder).control('', [
    Validators.required,
    Validators.pattern(RECOVERY_CODE_PATTERN),
  ]);
  // Sin el móvil: con uno de los códigos de recuperación
  readonly isRecovery = signal(false);
  private readonly codeInput = viewChild(CodeInput);

  // El botón pulsado desaparece con la vista anterior: el foco va al título de
  // la tarjeta, para que el lector siga desde ahí
  show(view: SecurityView): void {
    this.view.set(view);
    afterNextRender(
      () => {
        const title = this.title();
        if (title) {
          focusStatic(title.nativeElement);
        }
      },
      { injector: this.injector },
    );
  }

  openDisable(): void {
    this.code.reset();
    this.recoveryCode.reset();
    this.isRecovery.set(false);
    this.disableError.set(null);
    this.show('disable');
  }

  handleFinished(): void {
    this.show('status');
    this.status.reload();
    void this.toast.showSuccess('Doble factor activado.');
  }

  handleCancelled(): void {
    this.show('status');
  }

  toggleRecovery(): void {
    this.isRecovery.update((isRecovery) => !isRecovery);
    this.code.reset();
    this.recoveryCode.reset();
    this.disableError.set(null);
  }

  // Lo lanza el propio campo al completar las seis cifras
  async handleCode(): Promise<void> {
    if (this.code.valid) {
      await this.disable({ code: this.code.value });
    }
  }

  async handleRecoveryCode(): Promise<void> {
    if (this.recoveryCode.invalid) {
      this.recoveryCode.markAsTouched();
      return;
    }
    await this.disable({ recoveryCode: this.recoveryCode.value.trim() });
  }

  private async disable(code: TotpLoginCode): Promise<void> {
    if (this.isDisabling()) {
      return;
    }
    this.isDisabling.set(true);
    this.disableError.set(null);
    try {
      await this.totp.disable(code);
      if (this.status.value()?.isRequired) {
        await this.setUpNewPhone();
        return;
      }
      this.show('status');
      this.status.reload();
      void this.toast.showSuccess('Doble factor desactivado.');
    } catch (error) {
      const apiError = ApiError.fromHttpError(error);
      this.disableError.set(
        'recoveryCode' in code && apiError.code === 'INVALID_TOTP_CODE'
          ? 'Ese código de recuperación no es válido o ya lo has usado.'
          : getErrorMessage(apiError),
      );
      this.code.reset();
      this.codeInput()?.shake();
    } finally {
      this.isDisabling.set(false);
    }
  }

  // Obligatorio: sin el móvil anterior, la sesión renovada ya no entra en el
  // panel hasta configurar el nuevo
  private async setUpNewPhone(): Promise<void> {
    await this.auth.refreshAccessToken();
    await this.router.navigateByUrl(TOTP_REQUIRED_PATH);
  }
}
