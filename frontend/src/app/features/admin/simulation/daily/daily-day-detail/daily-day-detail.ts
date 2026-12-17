import { Component, computed, inject, input, linkedSignal, resource } from '@angular/core';
import { IonButton, IonCard, IonCardContent, IonCardHeader, IonCardTitle } from '@ionic/angular';
import { AdminDailySimulationService } from '../../../../../core/services/admin/admin-daily-simulation.service';
import {
  clockTime,
  dayTypeLabel,
  factorOrigin,
  formatNumber,
  LEG_LABELS,
  longDate,
  OUTCOME_LABELS,
  STATUS_LABELS,
  unmatchedShares,
  weatherLabel,
} from '../daily-labels';

const TRIPS_PAGE = 20;

// Un día simulado: su perfil (con la fuente o la marca de supuesto), los
// ajustes y el tiempo con que se simuló, los retrasos, las solicitudes sin
// plaza y sus viajes, paginados
@Component({
  selector: 'app-daily-day-detail',
  imports: [IonButton, IonCard, IonCardContent, IonCardHeader, IonCardTitle],
  templateUrl: './daily-day-detail.html',
  styleUrl: './daily-day-detail.scss',
})
export class DailyDayDetail {
  private readonly dailySimulation = inject(AdminDailySimulationService);

  readonly date = input.required<string>();

  // Al cambiar de día se vuelve a la primera página
  readonly offset = linkedSignal<string, number>({ source: this.date, computation: () => 0 });

  readonly day = resource({
    params: () => this.date(),
    loader: ({ params }) => this.dailySimulation.day(params),
  });
  readonly trips = resource({
    params: () => ({ date: this.date(), offset: this.offset() }),
    loader: ({ params }) =>
      this.dailySimulation.trips(params.date, { offset: params.offset, limit: TRIPS_PAGE }),
  });

  readonly title = computed(() => longDate(this.date()));
  readonly view = computed(() => {
    const day = this.day.value();
    if (day === undefined) return null;
    return {
      day,
      type: dayTypeLabel(day),
      status: STATUS_LABELS[day.status],
      attendance: formatNumber(day.attendance.value),
      origin: factorOrigin(day.attendance),
      weather: weatherLabel(day),
      unmatched: unmatchedShares(day),
    };
  });
  readonly tripRows = computed(() =>
    (this.trips.value()?.items ?? []).map((trip) => ({
      id: trip.id,
      departure: clockTime(trip.plannedDepartureMin),
      arrival: clockTime(trip.plannedArrivalMin),
      origin: trip.originTown,
      leg: LEG_LABELS[trip.leg],
      seats: `${trip.occupiedSeats}/${trip.offeredSeats}`,
      delay: trip.delayMin > 0 ? `${trip.delayMin} min` : '—',
      detour: `${trip.detourMin} min`,
      outcome: OUTCOME_LABELS[trip.outcome],
    })),
  );
  readonly tripsTotal = computed(() => this.trips.value()?.total ?? 0);
  readonly hasPrevious = computed(() => this.offset() > 0);
  readonly hasNext = computed(() => this.offset() + TRIPS_PAGE < this.tripsTotal());
  readonly pageLabel = computed(() => {
    const total = this.tripsTotal();
    const first = Math.min(total, this.offset() + 1);
    const last = Math.min(total, this.offset() + TRIPS_PAGE);
    return `${first}–${last} de ${total} viajes`;
  });

  handlePrevious(): void {
    this.offset.update((offset) => Math.max(0, offset - TRIPS_PAGE));
  }

  handleNext(): void {
    this.offset.update((offset) => offset + TRIPS_PAGE);
  }
}
