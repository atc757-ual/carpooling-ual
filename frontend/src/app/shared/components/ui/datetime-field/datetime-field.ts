import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { Capacitor } from '@capacitor/core';
import {
  afterNextRender,
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  forwardRef,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { EMPTY, fromEvent, map } from 'rxjs';
import {
  ControlValueAccessor,
  FormControl,
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
} from '@angular/forms';
import { IonDatetime, IonIcon, IonModal, IonPopover } from '@ionic/angular';
import { TRANSLOCO_TRANSPILER, TranslocoService } from '@jsverse/transloco';
import { calendarOutline, timeOutline } from 'ionicons/icons';
import { toIsoDate } from '../../../utils/date.util';
import { focusPickerInterior } from './datetime-focus';
import { translatePickerNames } from './datetime-names';
import { appLanguage } from '../../../../core/i18n/app-locale';
import { localizedComputed } from '../../../../core/i18n/localized-computed';

export type DatetimePresentation = 'date' | 'time';

// De 5 en 5 minutos
const MINUTE_VALUES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
// Desde aquí, el desplegable bajo el campo (escritorio)
const DESKTOP_QUERY = '(min-width: 768px)';

// El selector desplegado en línea en este momento: solo uno a la vez (al abrir
// la hora se pliega la fecha)
const expandedField = signal<object | null>(null);
// Para que cada campo tenga sus propios id (en Inicio y Buscar puede haber
// dos formularios a la vez, y con el mismo id un botón abriría el selector
// del otro)
let nextId = 0;

// «Hoy», «Mañana» o, desde el tercer día, «jue, 30 oct» (o «Thu, 30 Oct» en
// inglés). Por defecto, en el idioma activo de la app
export function formatDateLabel(
  isoDate: string,
  today = new Date(),
  lang: 'es' | 'en' = appLanguage(),
): string {
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  if (isoDate === toIsoDate(today)) {
    return lang === 'en' ? 'Today' : 'Hoy';
  }
  if (isoDate === toIsoDate(tomorrow)) {
    return lang === 'en' ? 'Tomorrow' : 'Mañana';
  }
  const locale = lang === 'en' ? 'en-GB' : 'es-ES';
  const formatter = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return formatter.format(new Date(`${isoDate}T00:00:00`));
}

// Fecha o hora (guía, «Campos»), con la etiqueta encima. Un botón con el valor
// y su icono («Hoy», «Mañana» o «jue, 30 oct») que abre el calendario de Ionic
// (lunes primero) o las ruedas de la hora en 24 h, de 5 en 5 minutos, con
// «Cancelar» y «Aceptar» de la app (los de Ionic van en mayúsculas y no se
// pueden cambiar): en el móvil, en una hoja desde abajo; en el escritorio, en
// un desplegable bajo el campo. Valor: «2026-10-27» o «08:00»
@Component({
  selector: 'app-datetime-field',
  imports: [NgTemplateOutlet, ReactiveFormsModule, IonDatetime, IonIcon, IonModal, IonPopover],
  templateUrl: './datetime-field.html',
  styleUrl: './datetime-field.scss',
  host: { '[class.datetime-field--expanded]': 'isInline() && isOpen()' },
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => DatetimeField), multi: true },
  ],
})
export class DatetimeField implements ControlValueAccessor {
  private readonly transpiler = inject(TRANSLOCO_TRANSPILER, { optional: true });
  private readonly transloco = this.transpiler
    ? inject(TranslocoService, { optional: true })
    : null;
  private readonly translation = toSignal(this.transloco?.selectTranslation() ?? EMPTY);

  readonly label = input.required<string>();
  readonly presentation = input<DatetimePresentation>('date');
  // Límites (ISO). En la fecha, «2026-11-26»; en la hora, con la fecha del día
  // en que valen («2026-11-26T10:35»): ese día, la rueda desactiva las anteriores
  readonly min = input<string>();
  readonly max = input<string>();

  // El valor va al ion-datetime con su propio control (el value accessor de
  // Ionic, el mismo que se usaba antes en cada formulario)
  protected readonly control = new FormControl('', { nonNullable: true });
  protected readonly icon = computed(() =>
    this.presentation() === 'date' ? calendarOutline : timeOutline,
  );
  protected readonly minuteValues = MINUTE_VALUES;
  private readonly id = `datetime-field-${++nextId}`;
  protected readonly pickerId = `${this.id}-picker`;
  protected readonly labelId = `${this.id}-label`;

  // El valor como signal, para el texto del botón
  private readonly value = signal('');
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  // Dentro de una ventana (p. ej. «Mi trayecto habitual»), el selector se
  // despliega debajo del campo, en la misma ventana: un desplegable se saldría
  // por debajo de ella y en el móvil sería una hoja encima de otra
  protected readonly isInline = signal(false);
  // El calendario sin «Aceptar»: al pulsar el día se elige y se pliega
  protected readonly isPickClosing = computed(() => this.isDesktop() || this.isInline());
  protected readonly displayValue = localizedComputed(() => {
    const value = this.value();
    if (!value) {
      return '';
    }
    const lang = this.transloco?.getActiveLang() === 'en' ? 'en' : 'es';
    return this.presentation() === 'date' ? formatDateLabel(value, new Date(), lang) : value;
  });

  // La hora para la rueda: con la fecha del límite si la tiene, para que Ionic
  // desactive las anteriores ese día; sin límite, tal cual («07:40»)
  protected readonly timePickerValue = computed(() => {
    const time = this.value();
    const day = this.min()?.includes('T') ? this.min()?.slice(0, 10) : undefined;
    if (!time) {
      return undefined;
    }
    return day ? `${day}T${time}` : time;
  });

  protected readonly pickerLocale = localizedComputed(() =>
    this.transloco?.getActiveLang() === 'en' ? 'en-GB' : 'es-ES',
  );

  protected readonly cancelLabel = computed(() => {
    return (this.translation() ? this.transloco?.translate('common.cancel') : null) ?? 'Cancelar';
  });

  protected readonly acceptLabel = computed(() => {
    return (this.translation() ? this.transloco?.translate('common.accept') : null) ?? 'Aceptar';
  });
  // En el navegador de escritorio, el desplegable; en el móvil, la hoja. Sigue
  // al ancho si cambia el tamaño de la ventana. En la app instalada
  // (Capacitor), siempre la hoja, también en tabletas
  private readonly desktopQuery = Capacitor.isNativePlatform()
    ? undefined
    : this.document.defaultView?.matchMedia?.(DESKTOP_QUERY);
  protected readonly isDesktop = toSignal(
    this.desktopQuery
      ? fromEvent<MediaQueryListEvent>(this.desktopQuery, 'change').pipe(
          map(({ matches }) => matches),
        )
      : EMPTY,
    { initialValue: this.desktopQuery?.matches ?? false },
  );
  // La hoja del móvil o el desplegable del escritorio, abiertos al pulsar el botón
  protected readonly isOpen = signal(false);
  // El elemento bajo el que se abre el desplegable: el botón (Ionic lo toma
  // del target del «evento»; con el clic sería el icono si se pulsa encima)
  protected readonly anchor = signal<{ target: HTMLElement } | undefined>(undefined);

  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  constructor() {
    this.control.valueChanges.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((value) => {
      this.value.set(value);
      this.onChange(value);
      this.onTouched();
    });
    effect(() => {
      const expanded = expandedField();
      untracked(() => {
        if (expanded !== this && this.isInline() && this.isOpen()) {
          this.isOpen.set(false);
        }
      });
    });
    afterRenderEffect(() => this.translateInlineNames());
    afterNextRender(() => {
      this.isInline.set(this.host.nativeElement.parentElement?.closest('ion-modal') != null);
    });
  }

  // «Aceptar» y «Cancelar»: en una hoja o un desplegable, Ionic la cierra; en
  // línea se pliega (cerrar la ventana de alrededor no)
  protected async handleConfirm(picker: IonDatetime, isConfirmed: boolean): Promise<void> {
    const isOverlay = !this.isInline();
    await (isConfirmed ? picker.confirm(isOverlay) : picker.cancel(isOverlay));
    if (!isOverlay) {
      this.isOpen.set(false);
    }
  }

  // En línea, el mismo botón lo despliega y lo pliega
  protected handleOpen(trigger: HTMLElement): void {
    if (this.isInline() && this.isOpen()) {
      this.isOpen.set(false);
      return;
    }
    this.anchor.set({ target: trigger });
    this.isOpen.set(true);
    if (this.isInline()) {
      expandedField.set(this);
    }
  }

  // En línea no hay desplegable que avise de que se ha abierto
  private translateInlineNames(): void {
    if (this.isInline() && this.isOpen()) {
      void translatePickerNames(this.host.nativeElement.querySelector('ion-datetime'));
    }
  }

  // Al abrirse el desplegable o la hoja, el foco entra en el calendario o en
  // las ruedas: si no, con el teclado no se llega (ver focusPickerInterior)
  protected handlePresented(event: Event): Promise<void> {
    const overlay = event.target as HTMLElement | null;
    const datetime = overlay?.querySelector<HTMLElement>('ion-datetime') ?? null;
    void translatePickerNames(datetime);
    return focusPickerInterior(datetime);
  }

  // La hora elegida, siempre como «HH:mm» (la rueda la da con fecha si la
  // tiene); un valor vacío o una lista no cambian nada
  protected handleTimeChange(value: string | string[] | null | undefined): void {
    if (typeof value !== 'string' || value === '') {
      return;
    }
    const time = value.includes('T') ? value.slice(11, 16) : value.slice(0, 5);
    if (time !== this.control.value) {
      this.control.setValue(time);
    }
  }

  // Escritorio: el día elegido cierra el desplegable (en el móvil cierra la
  // hoja su «Aceptar»)
  protected handleDatePicked(): void {
    if (this.isPickClosing()) {
      this.isOpen.set(false);
    }
  }

  writeValue(value: string | null): void {
    this.control.setValue(value ?? '', { emitEvent: false });
    this.value.set(value ?? '');
  }

  registerOnChange(onChange: (value: string) => void): void {
    this.onChange = onChange;
  }

  registerOnTouched(onTouched: () => void): void {
    this.onTouched = onTouched;
  }

  // La firma la impone ControlValueAccessor: el control interno sigue al de fuera
  setDisabledState(isDisabled: boolean): void {
    const toggle = isDisabled ? 'disable' : 'enable';
    this.control[toggle]({ emitEvent: false });
  }
}
