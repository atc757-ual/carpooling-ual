import { DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { ApiError } from '../../models/api-error.model';
import { TripEntryResponse } from '../../models/my-trips.model';
import { AuthService } from '../auth/auth.service';
import { LocationError, LocationService } from '../location/location.service';
import { TripsService } from '../trips/trips.service';
import { ScreenWakeLockService } from '../ui/screen-wake-lock.service';
import { DriverService } from './driver.service';

// Cada cuánto se envía la posición: algo más que el mínimo del backend
// (POSITION_MIN_INTERVAL_SECONDS, 10 s), para no chocar con él
export const POSITION_INTERVAL_MS = 15_000;
// Menos que esto desde el último envío, no se envía otra vez (el backend no
// admite dos posiciones en menos de 10 s)
const MIN_SEND_GAP_MS = 12_000;
// Sin enviar más de esto (pantalla bloqueada, otra app delante), se avisa al
// conductor al volver
export const SHARING_GAP_MS = 60_000;

// Mientras el viaje del conductor está en curso, envía su posición a los
// pasajeros (el mapa en vivo la pide cada 10 s). En la app nativa sigue con la
// app en segundo plano: envía según llegan las posiciones del GPS (cada 15 s
// como mucho). En el navegador solo se puede con la página a la vista: sigue
// la posición con el GPS, mantiene la pantalla encendida y, al volver a la
// app, envía al momento y avisa del rato sin compartir. Se para al terminar el viaje, al cerrar sesión o si el backend
// dice que ya no está en curso; un envío que falla (sin señal, demasiado
// seguido) se salta y sigue el siguiente
@Injectable({ providedIn: 'root' })
export class DriverTrackingService {
  private readonly driver = inject(DriverService);
  private readonly trips = inject(TripsService);
  private readonly location = inject(LocationService);
  private readonly auth = inject(AuthService);
  private readonly wakeLock = inject(ScreenWakeLockService);
  private readonly document = inject(DOCUMENT);

  // El viaje cuya posición se está compartiendo
  readonly tripId = signal<string | null>(null);
  // Minutos que estuvo sin compartir la última vez (null si no ha pasado)
  readonly gapMinutes = signal<number | null>(null);
  // En el navegador, sin el permiso de ubicación concedido (p. ej. «solo esta
  // vez», ya caducado): los envíos automáticos no lo vuelven a pedir, y la
  // pantalla ofrece «Compartir ubicación»
  readonly isLocationBlocked = signal(false);
  // Si la pantalla se mantiene encendida durante el viaje
  readonly isScreenKeptOn = this.wakeLock.isActive;

  private timer: ReturnType<typeof setInterval> | null = null;
  private watchId: string | null = null;
  private lastPoint: [number, number] | null = null;
  private lastSentAt: number | null = null;
  private readonly onVisibilityChange = (): void => {
    const tripId = this.tripId();
    if (tripId && this.document.visibilityState === 'visible') {
      this.checkGap();
      // La del GPS puede ser de antes de ocultarse: se pide la actual
      this.lastPoint = null;
      void this.send(tripId);
    }
  };

  constructor() {
    effect(() => {
      if (!this.auth.isLoggedIn()) {
        this.stop();
      }
    });
  }

  // Empieza (o sigue, si ya era este viaje) enviando la posición
  start(tripId: string): void {
    if (this.tripId() === tripId) {
      return;
    }
    this.stop();
    this.tripId.set(tripId);
    void this.watch(tripId);
    if (!Capacitor.isNativePlatform()) {
      void this.wakeLock.keepOn();
    }
    this.document.addEventListener('visibilitychange', this.onVisibilityChange);
    void this.send(tripId);
    this.timer = setInterval(() => void this.send(tripId), POSITION_INTERVAL_MS);
  }

  // Al abrir la app: si el conductor tiene un viaje en curso, sigue enviando.
  // Va el primero de «Próximos» (por la salida). Si la API falla, no pasa
  // nada: se retomará al volver a Tus viajes
  async resume(): Promise<void> {
    if (!this.auth.hasProfile('driver')) {
      return;
    }
    let items: TripEntryResponse[];
    try {
      ({ items } = await this.trips.listMyTripEntries('upcoming', 0));
    } catch (error) {
      if (error instanceof ApiError) {
        return;
      }
      throw error;
    }
    const live = items.find(
      (entry) => entry.role === 'driver' && entry.trip.status === 'in_progress',
    );
    if (live?.role === 'driver') {
      this.start(live.trip.id);
    }
  }

  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.watchId !== null) {
      void this.location.clearWatch(this.watchId);
      this.watchId = null;
    }
    this.document.removeEventListener('visibilitychange', this.onVisibilityChange);
    void this.wakeLock.release();
    this.lastPoint = null;
    this.lastSentAt = null;
    this.gapMinutes.set(null);
    this.isLocationBlocked.set(false);
    this.tripId.set(null);
  }

  // «Compartir ubicación»: lo pide el conductor, así que se puede preguntar.
  // false si no la da (sin permiso o sin GPS)
  async shareLocation(): Promise<boolean> {
    const tripId = this.tripId();
    if (tripId === null) {
      return false;
    }
    try {
      this.lastPoint = await this.location.getCurrentPoint('driving');
    } catch (error) {
      if (error instanceof LocationError) {
        return false;
      }
      throw error;
    }
    this.isLocationBlocked.set(false);
    if (this.watchId === null) {
      void this.watch(tripId);
    }
    void this.send(tripId);
    return true;
  }

  // El conductor ha leído el aviso del rato sin compartir
  dismissGap(): void {
    this.gapMinutes.set(null);
  }

  private async watch(tripId: string): Promise<void> {
    const id = await this.location.watchPoint((point) => {
      this.lastPoint = point;
      this.isLocationBlocked.set(false);
      // En segundo plano los temporizadores no son de fiar: se envía al llegar
      if (this.tripId() === tripId && this.isDueToSend(POSITION_INTERVAL_MS)) {
        void this.send(tripId);
      }
    }, 'driving');
    // Si entretanto se paró o cambió de viaje, ya no hace falta
    if (id !== null && this.tripId() !== tripId) {
      void this.location.clearWatch(id);
      return;
    }
    this.watchId = id;
  }

  private checkGap(): void {
    if (this.lastSentAt === null) {
      return;
    }
    const gap = Date.now() - this.lastSentAt;
    if (gap > SHARING_GAP_MS) {
      this.gapMinutes.set(Math.round(gap / 60_000));
    }
  }

  private isDueToSend(gapMs: number): boolean {
    return this.lastSentAt === null || Date.now() - this.lastSentAt >= gapMs;
  }

  // La última posición que dio el GPS o, si aún no ha dado ninguna, la actual
  private async send(tripId: string): Promise<void> {
    if (!this.isDueToSend(MIN_SEND_GAP_MS)) {
      return;
    }
    try {
      const point = this.lastPoint ?? (await this.readPointWithoutAsking());
      if (point === null) {
        return;
      }
      await this.driver.reportPosition(tripId, point);
      this.lastSentAt = Date.now();
    } catch (error) {
      if (error instanceof ApiError && error.code === 'TRIP_NOT_IN_PROGRESS') {
        this.stop();
      }
    }
  }

  // Los envíos que nadie ha pulsado (cada 15 s, al volver a la página) no
  // preguntan: en el navegador, sin el permiso concedido, cada lectura sacaría
  // el diálogo otra vez. null si no se puede leer sin preguntar
  private async readPointWithoutAsking(): Promise<[number, number] | null> {
    if (
      !Capacitor.isNativePlatform() &&
      (await this.location.checkDevicePermission()) !== 'granted'
    ) {
      this.isLocationBlocked.set(true);
      return null;
    }
    return this.location.getCurrentPoint('driving');
  }
}
