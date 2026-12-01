import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonCheckbox,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonRouterLink,
  IonSpinner,
  IonText,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  arrowBackOutline,
  eyeOffOutline,
  eyeOutline,
  lockClosedOutline,
  mailOutline,
  personOutline,
} from 'ionicons/icons';
import { ApiError } from '../../../core/models/api-error.model';
import { AuthService } from '../../../core/services/auth/auth.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import { AuthLayout } from '../../../shared/components/layout/auth-layout/auth-layout';
import { Combobox } from '../../../shared/components/ui/combobox/combobox';
import { EmailSuggestions } from '../../../shared/components/ui/email-suggestions/email-suggestions';
import { PhonePrefixSelect } from '../../../shared/components/ui/phone-prefix-select/phone-prefix-select';
import {
  LegalDocument,
  openLegalModal,
} from '../../../shared/components/modals/legal-modal/legal-modal';
import { IonicFormStatus } from '../../../shared/directives/ionic-form-status.directive';
import { getAuthErrorMessage } from '../../../shared/utils/auth-error-message.util';
import { focusFirstInvalidField } from '../../../shared/utils/focus-first-invalid.util';
import {
  FIRST_NAME_MAX_LENGTH,
  LAST_NAME_MAX_LENGTH,
  normalizePersonName,
  personNameErrorKey,
  personNameValidator,
  stripNameSymbols,
} from '../../../shared/utils/person-name.util';
import { getPhonePlaceholder, SPANISH_PREFIX } from '../../../shared/utils/phone-prefixes';
import {
  buildPhone,
  formatPhoneNumber,
  phoneNumberValidator,
  splitPhone,
} from '../../../shared/utils/phone.util';
import { getUalEmailErrorKey, ualEmailValidator } from '../../../shared/utils/ual-email.util';
import { NEW_PASSWORD_VALIDATORS } from '../../../shared/utils/password.util';

// Mismos límites que la API (POST /api/auth/register)
const VERIFY_PATH = '/auth/verify';

// Crear la cuenta (RF-01, RF-27) con el correo de la UAL, el teléfono y la
// aceptación de las normas. El registro no abre la sesión: después se
// verifica el correo con el código que se envía (/auth/verify)
@Component({
  selector: 'app-register',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    IonButton,
    IonButtons,
    IonCheckbox,
    IonContent,
    IonHeader,
    IonIcon,
    IonInput,
    IonRouterLink,
    IonSpinner,
    IonText,
    IonTitle,
    IonToolbar,
    AuthLayout,
    Combobox,
    EmailSuggestions,
    PhonePrefixSelect,
    IonicFormStatus,
    TranslocoPipe,
  ],
  templateUrl: './register.page.html',
  styleUrls: ['../auth-form.scss', './register.page.scss'],
})
export class RegisterPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly toast = inject(ToastService);
  private readonly transloco = inject(TranslocoService);
  private readonly modalController = inject(ModalController);

  readonly form = inject(NonNullableFormBuilder).group({
    firstName: [
      '',
      [Validators.required, Validators.maxLength(FIRST_NAME_MAX_LENGTH), personNameValidator()],
    ],
    lastName: [
      '',
      [Validators.required, Validators.maxLength(LAST_NAME_MAX_LENGTH), personNameValidator()],
    ],
    // El prefijo del país (España por defecto) y el número, solo con cifras
    phonePrefix: [SPANISH_PREFIX],
    // Opcional: solo sirve para que quien viaje contigo te llame, si lo compartes
    phone: ['', [phoneNumberValidator('phonePrefix')]],
    email: ['', [Validators.required, Validators.email, ualEmailValidator()]],
    password: ['', NEW_PASSWORD_VALIDATORS],
    acceptedTerms: [false, Validators.requiredTrue],
  });
  readonly isSubmitting = signal(false);
  private readonly phoneInput = viewChild<IonInput>('phoneInput');
  readonly isPasswordVisible = signal(false);
  readonly phonePlaceholder = signal(getPhonePlaceholder(SPANISH_PREFIX));

  protected readonly backIcon = arrowBackOutline;
  protected readonly personIcon = personOutline;
  protected readonly mailIcon = mailOutline;
  protected readonly lockIcon = lockClosedOutline;
  protected readonly eyeIcon = eyeOutline;
  protected readonly eyeOffIcon = eyeOffOutline;

  constructor() {
    const { firstName, lastName, phonePrefix, phone, email, password } = this.form.controls;
    // En el nombre y los apellidos no se pueden escribir números ni símbolos
    for (const name of [firstName, lastName]) {
      name.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
        const cleaned = stripNameSymbols(value);
        if (cleaned !== value) {
          name.setValue(cleaned, { emitEvent: false });
        }
      });
    }
    // Al cambiar de país, el número se muestra y se comprueba con sus reglas
    // (el aviso, al salir del campo)
    phonePrefix.valueChanges.pipe(takeUntilDestroyed()).subscribe((prefix) => {
      this.phonePlaceholder.set(getPhonePlaceholder(prefix));
      phone.setValue(formatPhoneNumber(prefix, phone.value), { emitEvent: false });
      phone.updateValueAndValidity();
      phone.markAsUntouched();
    });
    // En el número solo quedan cifras (en España, en grupos de tres); si se
    // pega uno completo (+39…), su prefijo pasa al desplegable
    phone.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      const split = splitPhone(value, phonePrefix.value);
      const shown = formatPhoneNumber(split.prefix, split.number);
      if (shown !== value) {
        phone.setValue(shown, { emitEvent: false });
      }
      if (split.prefix !== phonePrefix.value) {
        phonePrefix.setValue(split.prefix);
      }
    });
    // Mientras se corrige un campo, su aviso de error se quita; vuelve a
    // comprobarse al salir de él (Ionic lo marca como tocado al perder el foco)
    for (const field of [firstName, lastName, phone, email, password]) {
      field.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => field.markAsUntouched());
    }
  }

  firstNameErrorKey(): string {
    return personNameErrorKey(this.form.controls.firstName, 'firstName');
  }

  lastNameErrorKey(): string {
    return personNameErrorKey(this.form.controls.lastName, 'lastName');
  }

  emailErrorKey(): string {
    return getUalEmailErrorKey(this.form.controls.email);
  }

  passwordErrorKey(): string {
    return this.form.controls.password.hasError('required')
      ? 'auth.validation.passwordRequired'
      : 'auth.validation.passwordLength';
  }

  // Aviso de la casilla de las normas: ion-checkbox no tiene errorText
  isTermsErrorVisible(): boolean {
    const terms = this.form.controls.acceptedTerms;
    return terms.touched && terms.invalid;
  }

  // Abre las condiciones de uso o la política de privacidad sin salir del formulario
  openLegal(document: LegalDocument): Promise<void> {
    return openLegalModal(this.modalController, document);
  }

  // Tab desde los apellidos: al número del teléfono, no a su prefijo (el +34
  // casi nunca se cambia; se llega con Shift+Tab desde el número)
  handleNameTab(event: Event): void {
    event.preventDefault();
    void this.phoneInput()?.setFocus();
  }

  async handleSubmit(): Promise<void> {
    if (this.isSubmitting()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      void focusFirstInvalidField(this.host.nativeElement);
      return;
    }
    this.isSubmitting.set(true);
    const { firstName, lastName, phonePrefix, phone, email, password } = this.form.getRawValue();
    try {
      await this.auth.register({
        firstName: normalizePersonName(firstName),
        lastName: normalizePersonName(lastName),
        // Sin número, no se envía (es opcional)
        phone: phone.trim() === '' ? undefined : buildPhone(phonePrefix, phone),
        email,
        password,
        acceptedTerms: true,
      });
      // El correo no va en la URL: lo guarda AuthService al registrar
      await this.router.navigateByUrl(VERIFY_PATH);
      void this.toast.showSuccess(this.transloco.translate('auth.register.codeSent'));
    } catch (error) {
      void this.toast.showError(getAuthErrorMessage(ApiError.fromHttpError(error), this.transloco));
    } finally {
      this.isSubmitting.set(false);
    }
  }
}
