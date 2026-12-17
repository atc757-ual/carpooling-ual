import { TranslocoPipe } from '@jsverse/transloco';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  resource,
  signal,
  TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { HeadingContentService } from '../../../core/services/ui/heading-content.service';
import { Router, RouterLink } from '@angular/router';
import {
  IonButton,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonContent,
  IonList,
} from '@ionic/angular';
import {
  addCircleOutline,
  carSportOutline,
  helpCircleOutline,
  optionsOutline,
  personCircleOutline,
  searchOutline,
} from 'ionicons/icons';
import { translate } from '@jsverse/transloco';
import { TripEntryResponse } from '../../../core/models/my-trips.model';
import { MyTripsChangesService } from '../../../core/services/trips/my-trips-changes.service';
import { TripsService } from '../../../core/services/trips/trips.service';
import { SectionHeading } from '../../../shared/components/layout/section-heading/section-heading';
import { EmptyState } from '../../../shared/components/ui/empty-state/empty-state';
import { Illustration } from '../../../shared/components/ui/illustration/illustration';
import {
  Suggestion,
  SuggestionsCard,
} from '../../../shared/components/ui/suggestions-card/suggestions-card';
import { AuthService } from '../../../core/services/auth/auth.service';
import { UsualTripCard } from '../../matching/usual-trip/usual-trip-card/usual-trip-card';
import { UsualTripService } from '../../matching/usual-trip/usual-trip.service';
import { DriverTripSummary } from '../../trips/driver-trip-summary/driver-trip-summary';
import {
  driverEntry,
  groupByDay,
  passengerEntry,
  TripEntry,
} from '../../trips/my-trips/trip-entries';
import { localizedComputed } from '../../../core/i18n/localized-computed';
import { NextTripCard } from '../../trips/next-trip-card/next-trip-card';
import { PassengerTripCard } from '../../trips/passenger-trip-card/passenger-trip-card';

// Cuántos viajes de después se enseñan (el resto, en Tus viajes)
const FOLLOWING_LIMIT = 3;

// Inicio, la pestaña de entrada (la del coche): el próximo viaje, conduzca o
// vaya de pasajero, y debajo los siguientes. Con uno en marcha, abre su mapa.
// Sin viajes, Buscar y Publicar. Al lado (debajo en el móvil), el trayecto
// habitual si lo hay y «Te puede interesar». Así el coche de la navegación es
// una pantalla más y nunca se marcan dos pestañas
@Component({
  selector: 'app-live-tab',
  imports: [
    SectionHeading,
    IonContent,
    IonButton,
    IonList,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    RouterLink,
    NextTripCard,
    DriverTripSummary,
    PassengerTripCard,
    UsualTripCard,
    SuggestionsCard,
    EmptyState,
    Illustration,
    TranslocoPipe,
  ],
  templateUrl: './live-tab.page.html',
  styleUrls: ['../tab-page.scss', './live-tab.page.scss'],
})
export class LiveTabPage {
  private readonly trips = inject(TripsService);
  private readonly myTripsChanges = inject(MyTripsChangesService);
  private readonly auth = inject(AuthService);
  private readonly usualTrips = inject(UsualTripService);
  private readonly card = viewChild(NextTripCard);
  private readonly headingContent = inject(HeadingContentService);
  private readonly liveHeading = viewChild.required<TemplateRef<unknown>>('liveHeading');
  private readonly isVisible = signal(false);
  private readonly router = inject(Router);

  protected readonly emptyIcon = carSportOutline;

  readonly hasUsualTrip = computed(() => this.usualTrips.trip() !== null);

  // Te puede interesar. Sin viajes, Buscar y Publicar ya son los botones de
  // la tarjeta: aquí, preparar la cuenta (vehículos y preferencias, el
  // perfil). Con viajes, Publicar y Buscar según sus papeles. Siempre, Ayuda
  // (las preguntas de conductor y de pasajero, y el soporte)
  readonly suggestions = localizedComputed<Suggestion[]>(() => {
    this.auth.currentUser();
    const items: Suggestion[] = this.isEmpty() ? this.setupSuggestions() : this.tripSuggestions();
    items.push({
      link: '/tabs/profile/help',
      title: translate('labels.suggestions.helpTitle'),
      detail: translate('labels.suggestions.helpDetail'),
      icon: helpCircleOutline,
    });
    return items;
  });

  // El título según lo que hay: el próximo viaje o ninguno; mientras se
  // pregunta, el del próximo (el de la ruta)
  readonly headingText = localizedComputed(() => {
    if (this.isEmpty()) {
      return {
        title: translate('liveTab.emptyTitle'),
        subtitle: translate('liveTab.emptySubtitle'),
      };
    }
    return { title: translate('routes.live.title'), subtitle: translate('routes.live.subtitle') };
  });

  constructor() {
    // En la franja fija mientras se ve la pantalla; Ionic la guarda al cambiar
    // de pestaña, así que se pone al entrar y se quita al salir
    effect(() => {
      const template = this.liveHeading();
      if (this.isVisible()) {
        this.headingContent.show(template);
      }
    });
    // Con un viaje en marcha, directo a su mapa, como al pulsar el coche: la
    // app hace lo mismo se entre como se entre (al abrirla, va primero aquí).
    // Sin dejar esta pantalla en el historial, para que «atrás» no vuelva
    effect(() => {
      const card = this.card();
      if (this.isVisible() && card?.isLive()) {
        const link = card.link();
        untracked(() => void this.router.navigateByUrl(link, { replaceUrl: true }));
      }
    });
    inject(DestroyRef).onDestroy(() => this.headingContent.clear(this.liveHeading()));
  }

  // Sin viaje, una vez que la tarjeta ha preguntado (no parpadea al entrar)
  readonly isEmpty = computed(() => {
    const card = this.card();
    return card !== undefined && card.isKnown() && card.next() === null;
  });

  // Los próximos de Tus viajes (la primera página ya va por la salida), con
  // los que también cambian al publicar, cancelar o pedir plaza
  private readonly upcoming = resource({
    params: () => ({ version: this.myTripsChanges.version() }),
    loader: async () => {
      const { items } = await this.trips.listMyTripEntries('upcoming', 0);
      return Promise.all(items.map((item) => this.toEntry(item)));
    },
  });

  // Los que vienen después del de la tarjeta (ese no se repite)
  readonly following = computed<TripEntry[]>(() => {
    if (!this.upcoming.hasValue()) {
      return [];
    }
    const shownId = this.shownEntryId();
    return this.upcoming
      .value()
      .filter((entry) => entry.id !== shownId && !isInProgress(entry))
      .slice(0, FOLLOWING_LIMIT);
  });

  // Por días, como Tus viajes («Hoy», «Mañana», «Jue 18 dic»)
  readonly followingDays = localizedComputed(() => groupByDay(this.following()));

  // Ionic guarda la pantalla: al volver a la pestaña, el viaje de ahora
  ionViewWillEnter(): void {
    this.card()?.reload();
    this.upcoming.reload();
    // Ya al empezar a entrar: si no, durante la transición se veía el título
    // de la ruta y luego cambiaba (DidEnter lo vuelve a poner por si la
    // navegación lo ha limpiado entre medias)
    this.headingContent.show(this.liveHeading());
  }

  // Tras la navegación (que limpia la franja del título), la vuelve a poner
  ionViewDidEnter(): void {
    this.isVisible.set(true);
    this.headingContent.show(this.liveHeading());
  }

  ionViewWillLeave(): void {
    this.isVisible.set(false);
    this.headingContent.clear(this.liveHeading());
  }

  // El viaje de la tarjeta, con el id de su fila en Tus viajes
  private shownEntryId(): string | null {
    const next = this.card()?.next();
    if (!next) {
      return null;
    }
    return next.role === 'driver' ? `driver-${next.trip.id}` : `passenger-${next.request.id}`;
  }

  private setupSuggestions(): Suggestion[] {
    return [
      {
        link: '/tabs/profile/preferences',
        title: translate('labels.suggestions.setupTitle'),
        detail: translate('labels.suggestions.setupDetail'),
        icon: optionsOutline,
      },
      {
        link: '/tabs/profile',
        title: translate('labels.suggestions.profileTitle'),
        detail: translate('labels.suggestions.profileDetail'),
        icon: personCircleOutline,
      },
    ];
  }

  private tripSuggestions(): Suggestion[] {
    const items: Suggestion[] = [];
    if (this.auth.hasProfile('driver')) {
      items.push({
        link: '/tabs/publish',
        title: translate('labels.suggestions.publishTitle'),
        detail: translate('labels.suggestions.publishDetail'),
        icon: addCircleOutline,
      });
    }
    if (this.auth.hasProfile('passenger')) {
      items.push({
        link: '/tabs/search',
        title: translate('labels.suggestions.searchTitle'),
        detail: translate('labels.suggestions.searchDetail'),
        icon: searchOutline,
      });
    }
    return items;
  }

  private async toEntry(item: TripEntryResponse): Promise<TripEntry> {
    if (item.role === 'driver') {
      return driverEntry(item.trip);
    }
    const trip = await this.trips.getTrip(item.request.trip.id);
    return passengerEntry({ request: item.request, trip });
  }
}

function isInProgress(entry: TripEntry): boolean {
  const trip = entry.role === 'driver' ? entry.trip : entry.item.trip;
  return trip.status === 'in_progress';
}
