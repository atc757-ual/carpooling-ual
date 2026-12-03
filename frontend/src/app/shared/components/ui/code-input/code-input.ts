import {
  Component,
  afterNextRender,
  DestroyRef,
  ElementRef,
  forwardRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ControlValueAccessor,
  FormControl,
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
} from '@angular/forms';
import { IonInputOtp } from '@ionic/angular';
import { TRANSLOCO_TRANSPILER, TranslocoService } from '@jsverse/transloco';
import { whenIonicReady } from '../../../utils/ionic-ready.util';

const CODE_LENGTH = 6;
// Cuántos fotogramas se espera, como mucho, a que Ionic pinte las casillas
const MAX_RENDER_FRAMES = 30;

// Fotograma a fotograma, hasta que estén las seis casillas o se acabe la espera
function waitForDigits(root: ParentNode, framesLeft: number): Promise<void> {
  if (framesLeft <= 0 || root.querySelectorAll('input').length >= CODE_LENGTH) {
    return Promise.resolve();
  }
  return new Promise((resolve) =>
    requestAnimationFrame(() => resolve(waitForDigits(root, framesLeft - 1))),
  );
}
// Lo que dura el tintineo (el de code-input.scss)
const SHAKE_MS = 400;
// Lo que admite cada casilla: una cifra
const DIGIT_PATTERN = '[0-9]';

// Código de 6 cifras enviado por correo (verificar el correo, recuperar la
// contraseña): seis casillas, y pegar el código del correo lo reparte entre
// ellas. Se usa como cualquier campo de un formulario reactivo:
// <app-code-input formControlName="code" labelledBy="id-de-la-etiqueta"
//   (completed)="handleSubmit()" />
// Sin botón de enviar: al completar las seis casillas avisa (completed); si el
// código es incorrecto, quien lo usa llama a shake()
@Component({
  selector: 'app-code-input',
  imports: [ReactiveFormsModule, IonInputOtp],
  templateUrl: './code-input.html',
  styleUrl: './code-input.scss',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => CodeInput), multi: true },
  ],
})
export class CodeInput implements ControlValueAccessor {
  // Id de la etiqueta visible que nombra el campo (aria-labelledby)
  readonly labelledBy = input.required<string>();
  // El foco en la primera casilla al aparecer (en una ventana, tras pedir el
  // código). En una pantalla, no: el foco va a su título para que el lector
  // anuncie la pantalla y lo que explica (ScreenFocusService)
  readonly focusOnStart = input(true);
  // Las seis casillas rellenas (escritas o pegadas): se puede enviar
  readonly completed = output<void>();
  readonly isShaking = signal(false);
  // Código incorrecto: borde rojo hasta que se vuelve a escribir (foco)
  readonly isWrong = signal(false);
  private readonly otpElement = viewChild(IonInputOtp, { read: ElementRef });

  // Las casillas trabajan con su propio control (el de Ionic); este componente
  // lo mantiene igual que el del formulario que lo usa. Sin validadores: el
  // código se envía solo al completarlo y el error se ve con el rojo de 2px
  // (shake); con ellos, Ionic pintaba en rojo el código a medio escribir
  protected readonly code = new FormControl('', { nonNullable: true });
  protected readonly codeLength = CODE_LENGTH;

  private onChange: (code: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;
  // Opcional, como en DatetimeField: sin Transloco (p. ej. en tests), las
  // etiquetas de las casillas van en español
  private readonly transpiler = inject(TRANSLOCO_TRANSPILER, { optional: true });
  private readonly transloco = this.transpiler
    ? inject(TranslocoService, { optional: true })
    : null;

  constructor() {
    // Solo cifras en cada casilla (ver code-input.html) y el foco en la primera
    afterNextRender(() => {
      const element = this.otpElement()?.nativeElement as HTMLIonInputOtpElement | undefined;
      if (element) {
        element.pattern = DIGIT_PATTERN;
        // Al aparecer, listo para escribir (tras un error, no: ver shake)
        if (this.focusOnStart()) {
          void element.setFocus(0);
        }
        void this.labelDigits(element);
      }
    });
    // Al cambiar de idioma, las etiquetas de las casillas también
    this.transloco?.langChanges$.pipe(takeUntilDestroyed()).subscribe(() => {
      const element = this.otpElement()?.nativeElement as HTMLIonInputOtpElement | undefined;
      if (element) {
        void this.labelDigits(element);
      }
    });
    this.code.valueChanges.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((code) => {
      this.onChange(code);
      this.onTouched();
    });
  }

  // Ionic etiqueta cada casilla «Input 1 of 6», fijo y en inglés (WCAG
  // 3.1.2): se cambia por «Dígito 1 de 6» en el idioma de la app. El grupo ya
  // lleva el nombre del campo (labelledBy)
  private async labelDigits(element: HTMLIonInputOtpElement): Promise<void> {
    // Ionic pinta las casillas un poco después: se espera a que estén todas
    const root = element.shadowRoot ?? element;
    await waitForDigits(root, MAX_RENDER_FRAMES);
    root.querySelectorAll('input').forEach((digit, index) => {
      const params = { position: index + 1, total: CODE_LENGTH };
      const label =
        this.transloco?.translate('common.codeDigit', params) ??
        `Dígito ${params.position} de ${params.total}`;
      digit.setAttribute('aria-label', label);
    });
  }

  // Con reset y no setValue: al vaciarlo el formulario (p. ej. tras un código
  // incorrecto), las casillas vuelven a estar sin tocar, no en rojo
  writeValue(code: string | null): void {
    this.code.reset(code ?? '', { emitEvent: false });
  }

  registerOnChange(onChange: (code: string) => void): void {
    this.onChange = onChange;
  }

  registerOnTouched(onTouched: () => void): void {
    this.onTouched = onTouched;
  }

  // La firma la fija Angular (ControlValueAccessor)
  setDisabledState(isDisabled: boolean): void {
    const action = isDisabled ? 'disable' : 'enable';
    this.code[action]({ emitEvent: false });
  }

  // El foco en la primera casilla (p. ej. tras pedir otro código: es donde
  // sigue la tarea, en vez de quedarse en el botón)
  focusFirst(): void {
    const element = this.otpElement()?.nativeElement as HTMLIonInputOtpElement | undefined;
    // Recién aparecidas (p. ej. al enviar el primer código), Ionic aún no ha
    // dibujado las casillas: se espera a que esté listo
    if (element) {
      void whenIonicReady(element).then(() => element.setFocus(0));
    }
  }

  // Código incorrecto: las casillas tintinean (y el móvil vibra, si puede) y
  // se quedan en rojo hasta que se pincha en una para escribirlo de nuevo
  shake(): void {
    this.isShaking.set(false);
    // En el siguiente fotograma, para que la animación vuelva a empezar
    requestAnimationFrame(() => this.isShaking.set(true));
    setTimeout(() => this.isShaking.set(false), SHAKE_MS);
    navigator.vibrate?.(SHAKE_MS);
    this.isWrong.set(true);
    // Sin foco (se quedaba en la última casilla): al pinchar, Ionic lo lleva a
    // la primera vacía y el borde vuelve al azul
    (document.activeElement as HTMLElement | null)?.blur();
  }
}
