import { Component, computed, effect, ElementRef, input, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormControl } from '@angular/forms';
import { IonButton, IonDatetime, IonIcon, IonModal } from '@ionic/angular';
import { TranslocoPipe } from '@jsverse/transloco';
import { timeOutline } from 'ionicons/icons';
import { merge } from 'rxjs';
import { appLanguage } from '../../../core/i18n/app-locale';
import { SearchRangeControl } from '../../../core/models/platform-settings.model';
import { ModalHeader } from '../../../shared/components/modals/modal-header/modal-header';
import { translatePickerNames } from '../../../shared/components/ui/datetime-field/datetime-names';
import { DEFAULT_RANGE_MIN, MAX_RANGE_MIN, MIN_RANGE_MIN } from '../trip-search';

const MINUTES_PER_DAY = 24 * 60;
const LAST_MINUTE = MINUTES_PER_DAY - 5;
// B: la regla del día entero, una marca cada 5 min, de 8 px (1 h, 96 px)
const TAPE_STEP_PX = 8;
const TAPE_TICKS = Array.from({ length: MINUTES_PER_DAY / 5 }, (_, index) => index * 5);
// B: tras dejar de deslizar, cuánto se espera para devolver la regla a la
// primera hora posible si se ha ido a una pasada
const TAPE_SETTLE_MS = 150;
const MINUTE_VALUES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
// Los márgenes (botones de A y de B), entre 30 min y 1 h: 30 y 60 son los que
// se simularon en S6 (ventana solo hacia atrás); 45 es un valor intermedio
// entre los dos, no simulado
export const MARGIN_OPTIONS = [30, 45, 60];
// Para que cada campo tenga sus propios id (en Inicio y Buscar puede haber
// dos formularios a la vez)
let nextId = 0;

export function toMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function toTime(minutes: number): string {
  const clamped = Math.min(Math.max(minutes, 0), LAST_MINUTE);
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
}

// «30 min», «1 h» o «1 h 15 min»
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return `${rest} min`;
  }
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

// La hora que propone la ventana al abrirla sin hora elegida: dentro de media
// hora, de 5 en 5 (a las 10:12, las 10:45), como la hora por defecto del
// formulario (LEAD_MINUTES en trip-search-form), y nunca antes de la primera
// que se puede elegir hoy
const SUGGESTED_LEAD_MIN = 30;
function suggestedAnchor(minTime: string | undefined, now = new Date()): number {
  const next = Math.ceil((now.getHours() * 60 + now.getMinutes() + SUGGESTED_LEAD_MIN) / 5) * 5;
  const earliest = minTime ? toMinutes(minTime.slice(-5)) : 0;
  return Math.min(Math.max(next, earliest), LAST_MINUTE);
}

// El rango de horas de Buscar. En el formulario, un solo campo vacío al
// empezar («Elige hora»; luego la hora, «09:00») que abre una ventana. La hora
// del formulario (time) es la que manda: al ir, la llegada más tarde; al
// volver, la salida más temprana; range, los minutos hacia el lado abierto
// (por defecto 30). Dos variantes, según el panel (las prueba el tutor):
// - A («question»): una pregunta y la rueda abierta, a todo el ancho
// - B («tape»): una regla de las 24 h, como una cinta métrica, que se desliza
//   bajo una aguja fija (la hora que manda)
// En las dos, la línea con los dos extremos y, debajo, el margen con botones
@Component({
  selector: 'app-time-range-field',
  imports: [
    NgTemplateOutlet,
    IonButton,
    IonDatetime,
    IonIcon,
    IonModal,
    ModalHeader,
    TranslocoPipe,
  ],
  templateUrl: './time-range-field.html',
  styleUrl: './time-range-field.scss',
})
export class TimeRangeField {
  readonly timeControl = input.required<FormControl<string>>();
  readonly rangeControl = input.required<FormControl<number>>();
  readonly mode = input<SearchRangeControl>('question');
  readonly isToCampus = input(true);
  // Hoy, la primera hora que se puede elegir («2026-12-21T10:05»)
  readonly minTime = input<string | undefined>(undefined);
  // Tras pulsar «Buscar viaje» sin hora: en rojo
  readonly hasError = input(false);

  protected readonly timeIcon = timeOutline;
  protected readonly labelId = `time-range-${nextId++}`;
  protected readonly marginOptions = MARGIN_OPTIONS;
  protected readonly minuteValues = MINUTE_VALUES;
  protected readonly formatDuration = formatDuration;
  protected readonly locale = computed(() => (appLanguage() === 'en' ? 'en-GB' : 'es-ES'));

  // Lo guardado en el formulario: null mientras no se ha elegido la hora
  private readonly saved = signal<{ anchor: number; range: number } | null>(null);
  // En el campo, solo la hora que manda («09:00»): el rango, en la ventana
  readonly savedText = computed(() => {
    const saved = this.saved();
    return saved ? toTime(saved.anchor) : null;
  });

  // En la ventana, el borrador: no toca el formulario hasta «Aceptar»
  readonly isOpen = signal(false);
  readonly anchor = signal<number | null>(null);
  readonly range = signal(DEFAULT_RANGE_MIN);
  private readonly draftSides = computed(() => {
    const anchor = this.anchor();
    return anchor === null ? null : this.sides(anchor, this.effectiveRange());
  });
  readonly startTime = computed(() => {
    const sides = this.draftSides();
    return sides ? toTime(sides[0]) : '';
  });
  readonly endTime = computed(() => {
    const sides = this.draftSides();
    return sides ? toTime(sides[1]) : '';
  });
  readonly anchorTime = computed(() => {
    const anchor = this.anchor();
    return anchor === null ? '' : toTime(anchor);
  });
  // La rueda de A: con la fecha del límite delante para que Ionic desactive
  // las horas pasadas de hoy
  readonly wheelValue = computed(() => {
    const time = this.anchorTime();
    const day = this.minTime()?.slice(0, 10);
    return day ? `${day}T${time}:00` : time;
  });

  // Hoy, la primera hora que se puede elegir, en minutos (otro día, 0): dentro
  // de media hora (earliestTime en trip-search-form)
  readonly earliestMinutes = computed(() => {
    const minTime = this.minTime();
    return minTime ? toMinutes(minTime.slice(-5)) : 0;
  });
  // Hoy, ahora (otro día, 0): el rango y la línea no empiezan antes
  protected readonly nowMinutes = computed(() =>
    this.minTime() ? Math.max(this.earliestMinutes() - SUGGESTED_LEAD_MIN, 0) : 0,
  );
  // Cuánto margen cabe: hoy, al ir, entre ahora y la hora elegida (a las 02:10
  // con llegada a las 02:40, 30 min); al volver, hasta el final del día. Los
  // botones que no caben se desactivan
  readonly maxMargin = computed(() => {
    const anchor = this.anchor();
    if (anchor === null) {
      return MAX_RANGE_MIN;
    }
    if (!this.isToCampus()) {
      return LAST_MINUTE - anchor;
    }
    return this.minTime() ? anchor - this.nowMinutes() : anchor;
  });
  // El margen que se aplica: el elegido si cabe; si no, el botón más grande
  // que cabe. El elegido se recuerda: al mover la hora más tarde, vuelve
  readonly effectiveRange = computed(() => {
    const range = this.range();
    const max = this.maxMargin();
    if (range <= max) {
      return range;
    }
    const fitting = MARGIN_OPTIONS.filter((option) => option <= max);
    return fitting.at(-1) ?? Math.max(max, MIN_RANGE_MIN);
  });

  // B: la regla
  protected readonly tapeTicks = TAPE_TICKS;
  protected readonly lastMinute = LAST_MINUTE;
  protected readonly toTime = toTime;
  private readonly tape = viewChild<ElementRef<HTMLElement>>('tape');
  private settleTimer: ReturnType<typeof setTimeout> | undefined;
  // El ancho del margen en la regla (30 min, 48 px): la aguja siempre está en
  // el centro, así que el margen no se mueve al deslizar
  readonly bandWidth = computed(() => {
    const sides = this.draftSides();
    return sides ? ((sides[1] - sides[0]) / 5) * TAPE_STEP_PX : 0;
  });

  constructor() {
    effect((onCleanup) => {
      const time = this.timeControl();
      const range = this.rangeControl();
      this.readSaved();
      const subscription = merge(time.valueChanges, range.valueChanges).subscribe(() =>
        this.readSaved(),
      );
      onCleanup(() => subscription.unsubscribe());
    });
    effect(() => {
      this.isToCampus();
      this.readSaved();
    });
  }

  // [más temprana, más tarde]: al ir, el rango queda antes de la hora; al
  // volver, después. Hoy, al ir, el rango no empieza antes de ahora: un viaje
  // que llegase antes ya habría salido
  private sides(anchor: number, range: number): [number, number] {
    return this.isToCampus()
      ? [Math.min(Math.max(anchor - range, this.nowMinutes()), anchor), anchor]
      : [anchor, Math.min(anchor + range, LAST_MINUTE)];
  }

  private readSaved(): void {
    const time = this.timeControl().value;
    const range = Math.min(Math.max(this.rangeControl().value, MIN_RANGE_MIN), MAX_RANGE_MIN);
    this.saved.set(time ? { anchor: toMinutes(time), range } : null);
  }

  open(): void {
    const saved = this.saved();
    this.range.set(saved?.range ?? DEFAULT_RANGE_MIN);
    // La ventana ya marca una hora (la guardada o la siguiente media hora):
    // en A, la rueda; en B, la línea viva, que necesita algo que arrastrar
    // Si la guardada ya ha pasado (se eligió hace un rato), se propone otra
    const isPast = saved !== null && saved.anchor < this.earliestMinutes();
    const anchor = saved && !isPast ? saved.anchor : suggestedAnchor(this.minTime());
    this.anchor.set(anchor);
    this.isOpen.set(true);
  }

  accept(): void {
    if (this.anchor() === null) {
      return;
    }
    // Con la ventana abierta un rato, la hora puede haber quedado antes de la
    // primera posible: sube a ella
    const anchor = Math.max(this.anchor()!, this.earliestMinutes());
    this.rangeControl().setValue(this.effectiveRange(), { emitEvent: false });
    this.timeControl().setValue(toTime(anchor));
    this.rangeControl().markAsDirty();
    this.timeControl().markAsDirty();
    this.isOpen.set(false);
  }

  close(): void {
    this.isOpen.set(false);
  }

  handleWheelChange(value: unknown): void {
    // «09:00» o, con el límite de hoy, «2026-12-21T09:00:00»
    const time = typeof value === 'string' ? /\d{2}:\d{2}/.exec(value)?.[0] : undefined;
    if (time) {
      this.anchor.set(toMinutes(time));
    }
  }

  setMargin(minutes: number): void {
    this.range.set(minutes);
  }

  // Al abrirse la ventana: A, los nombres de las ruedas en el idioma de la app;
  // B, la regla se coloca con la hora bajo la aguja
  handlePresented(event: Event): void {
    const modal = event.target as HTMLElement | null;
    void translatePickerNames(modal?.querySelector<HTMLElement>('ion-datetime') ?? null);
    this.scrollTape('instant');
  }

  // B: al deslizar la regla, la marca bajo la aguja es la hora. Hoy no baja
  // de la primera posible: si se va a una pasada, al soltar vuelve a ella
  handleTapeScroll(): void {
    const tape = this.tape()?.nativeElement;
    if (!tape) {
      return;
    }
    const minutes = Math.round(tape.scrollLeft / TAPE_STEP_PX) * 5;
    const earliest = this.earliestMinutes();
    this.anchor.set(Math.min(Math.max(minutes, earliest), LAST_MINUTE));
    clearTimeout(this.settleTimer);
    if (minutes < earliest) {
      this.settleTimer = setTimeout(() => this.scrollTape('smooth'), TAPE_SETTLE_MS);
    }
  }

  // B: con el teclado, en el range nativo: de 5 en 5 min (flechas) o de hora
  // en hora (Re Pág/Av Pág; el navegador saltaría un 10 % del día)
  handleTapeKey(event: KeyboardEvent): void {
    const steps: Record<string, number> = {
      ArrowLeft: -5,
      ArrowDown: -5,
      ArrowRight: 5,
      ArrowUp: 5,
      PageDown: -60,
      PageUp: 60,
    };
    const step = steps[event.key];
    const anchor = this.anchor();
    if (step === undefined || anchor === null) {
      return;
    }
    event.preventDefault();
    this.anchor.set(Math.min(Math.max(anchor + step, this.earliestMinutes()), LAST_MINUTE));
    // Sin animación: con ella, el lector de pantalla leería cada hora de paso
    this.scrollTape('instant');
  }

  // B: el range nativo cambiado de otra forma (Inicio, Fin, el lector de
  // pantalla)
  handleTapeInput(value: string): void {
    this.anchor.set(Math.min(Math.max(Number(value), this.earliestMinutes()), LAST_MINUTE));
    this.scrollTape('instant');
  }

  // B, en el ordenador: la rueda del ratón mueve la regla de 15 en 15 min (la
  // rueda es vertical y la regla, horizontal)
  handleTapeWheel(event: WheelEvent): void {
    const tape = this.tape()?.nativeElement;
    if (!tape || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) {
      return;
    }
    event.preventDefault();
    tape.scrollBy({ left: Math.sign(event.deltaY) * 3 * TAPE_STEP_PX, behavior: 'smooth' });
  }

  // B, con el ratón: arrastrar la regla (con el dedo ya se desliza sola). Sin
  // encaje mientras se arrastra; al soltar, encaja en la marca bajo la aguja
  readonly isDraggingTape = signal(false);
  private dragStart: { x: number; scrollLeft: number } | null = null;

  handleTapePointerDown(event: PointerEvent): void {
    const tape = this.tape()?.nativeElement;
    if (!tape || event.pointerType !== 'mouse' || event.button !== 0) {
      return;
    }
    this.dragStart = { x: event.clientX, scrollLeft: tape.scrollLeft };
    tape.setPointerCapture(event.pointerId);
    this.isDraggingTape.set(true);
  }

  handleTapePointerMove(event: PointerEvent): void {
    const tape = this.tape()?.nativeElement;
    if (tape && this.dragStart) {
      tape.scrollLeft = this.dragStart.scrollLeft - (event.clientX - this.dragStart.x);
    }
  }

  handleTapePointerUp(event: PointerEvent): void {
    if (!this.dragStart) {
      return;
    }
    this.dragStart = null;
    this.tape()?.nativeElement.releasePointerCapture(event.pointerId);
    this.isDraggingTape.set(false);
    this.scrollTape('smooth');
  }

  private scrollTape(behavior: ScrollBehavior): void {
    const anchor = this.anchor();
    if (anchor !== null) {
      this.tape()?.nativeElement.scrollTo({ left: (anchor / 5) * TAPE_STEP_PX, behavior });
    }
  }
}
