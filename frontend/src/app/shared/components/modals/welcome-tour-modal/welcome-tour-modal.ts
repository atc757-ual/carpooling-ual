import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { IonButton, IonIcon, IonItem, IonLabel, IonList, ModalController } from '@ionic/angular';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  addCircleOutline,
  carSportOutline,
  chatbubblesOutline,
  helpCircleOutline,
  homeOutline,
  mapOutline,
  notificationsOutline,
  personOutline,
  searchOutline,
} from 'ionicons/icons';

interface TourItem {
  // La clave de su nombre en la navegación (common.nav.*) y de su explicación
  // (tour.items.*)
  key: string;
  icon: string;
}

interface TourStep {
  key: 'main' | 'home' | 'updates' | 'account';
  items: readonly TourItem[];
}

// Los pasos agrupan las partes de la app por dónde están, con los mismos
// iconos que la navegación
export const TOUR_STEPS: readonly TourStep[] = [
  {
    key: 'main',
    items: [
      { key: 'search', icon: searchOutline },
      { key: 'publish', icon: addCircleOutline },
      { key: 'trips', icon: mapOutline },
    ],
  },
  // Inicio, aparte: la pestaña cambia con tu próximo viaje (sus tres estados,
  // en dibujo, en vez de la lista)
  {
    key: 'home',
    items: [{ key: 'home', icon: homeOutline }],
  },
  {
    key: 'updates',
    items: [
      { key: 'notifications', icon: notificationsOutline },
      { key: 'messages', icon: chatbubblesOutline },
    ],
  },
  {
    key: 'account',
    items: [
      { key: 'profile', icon: personOutline },
      { key: 'help', icon: helpCircleOutline },
    ],
  },
];

// La app en pequeño, en el orden de la pantalla: la cabecera (Ayuda, Mi perfil
// y Notificaciones) y la navegación (en el móvil, la barra de abajo)
const ICONS: Record<string, string> = Object.fromEntries(
  TOUR_STEPS.flatMap((step) => step.items.map((item) => [item.key, item.icon])),
);
const HEADER_KEYS = ['help', 'profile', 'notifications'];
const NAV_KEYS = ['search', 'publish', 'home', 'trips', 'messages'];

// Los tres estados de Inicio, como se ven en la barra: la casa; el coche con la
// salida; y el coche en su círculo con «En curso»
export const HOME_STATES = [
  { key: 'none', icon: homeOutline },
  { key: 'next', icon: carSportOutline },
  { key: 'live', icon: carSportOutline },
] as const;

function toSlots(keys: string[]): TourItem[] {
  return keys.map((key) => ({ key, icon: ICONS[key] }));
}

// Lo que hay que deslizar para cambiar de paso: 48px (3rem)
const SWIPE_MIN_PX = 48;

// El recorrido de bienvenida, en la hoja de abajo con el alto de su contenido
// (en escritorio, la ventana centrada): un paso por grupo, con «Atrás» y
// «Siguiente» (en el último, «Entendido»), deslizando también en el móvil, y
// «Omitir» en cualquier paso. Al cambiar de paso, el foco va al título (lo lee
// el lector de pantalla)
@Component({
  selector: 'app-welcome-tour-modal',
  imports: [IonButton, IonIcon, IonItem, IonLabel, IonList, TranslocoPipe],
  templateUrl: './welcome-tour-modal.html',
  styleUrls: ['../permissions-modal/permissions-modal.scss', './welcome-tour-modal.scss'],
})
export class WelcomeTourModal {
  private readonly modalController = inject(ModalController);
  private readonly injector = inject(Injector);
  private readonly stepTitle = viewChild<ElementRef<HTMLElement>>('stepTitle');
  private swipeStartX: number | null = null;

  protected readonly steps = TOUR_STEPS;
  protected readonly headerSlots = toSlots(HEADER_KEYS);
  protected readonly navSlots = toSlots(NAV_KEYS);
  protected readonly logoIcon = carSportOutline;
  protected readonly homeStates = HOME_STATES;
  readonly stepIndex = signal(0);
  readonly step = computed(() => TOUR_STEPS[this.stepIndex()]);
  readonly isFirst = computed(() => this.stepIndex() === 0);
  readonly isLast = computed(() => this.stepIndex() === TOUR_STEPS.length - 1);

  isHighlighted(key: string): boolean {
    return this.step().items.some((item) => item.key === key);
  }

  async handleNext(): Promise<void> {
    if (this.isLast()) {
      await this.modalController.dismiss(null, 'done');
      return;
    }
    this.goTo(this.stepIndex() + 1);
  }

  handleBack(): void {
    if (!this.isFirst()) {
      this.goTo(this.stepIndex() - 1);
    }
  }

  async handleSkip(): Promise<void> {
    await this.modalController.dismiss(null, 'skip');
  }

  handleSwipeStart(event: PointerEvent): void {
    this.swipeStartX = event.clientX;
  }

  // Hacia la izquierda, el siguiente (sin cerrar en el último); hacia la
  // derecha, el anterior
  handleSwipeEnd(event: PointerEvent): void {
    if (this.swipeStartX === null) {
      return;
    }
    const distance = event.clientX - this.swipeStartX;
    this.swipeStartX = null;
    if (distance <= -SWIPE_MIN_PX && !this.isLast()) {
      this.goTo(this.stepIndex() + 1);
    } else if (distance >= SWIPE_MIN_PX) {
      this.handleBack();
    }
  }

  private goTo(index: number): void {
    this.stepIndex.set(index);
    afterNextRender(() => this.stepTitle()?.nativeElement.focus(), { injector: this.injector });
  }
}
