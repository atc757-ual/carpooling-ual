import type { AppLanguage } from '../../shared/i18n/app-language';
import { translate } from '../../shared/i18n/translate';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DataSource,
  EntitySubscriberInterface,
  TransactionCommitEvent,
  TransactionRollbackEvent,
} from 'typeorm';
import type { MailConfig } from '../../config/mail.config';
import { AfterCommitQueue } from '../../shared/database/after-commit-queue';
import { MailSender } from '../../shared/mail/mail-sender';
import { TripViewerAccessService } from '../trips/trip-viewer-access.service';
import { TripsService } from '../trips/trips.service';
import { UsersService } from '../users/users.service';
import {
  buildSeatConfirmedMail,
  buildTripFinishedMail,
  TripMailData,
} from './mail/trip-mails';
import { RequestChangesRecorder } from './request-changes';

type TripEmailKind = 'seat_confirmed' | 'trip_finished';

interface PendingTripEmail {
  kind: TripEmailKind;
  requestId: string;
  tripId: string;
  passengerId: string;
  pickupName: string | null;
  pickupAt: Date | null;
}

// Correos del viaje al pasajero: al
// confirmarse su plaza y al terminar su viaje (con el enlace para valorar).
// Sin SMS: el inicio, la recogida y el fin ya van por push. Observa los
// cambios de las solicitudes, apunta el correo en la transacción del cambio y
// solo lo envía si se confirma (como las push). Un fallo al enviar no deshace
// nada: se registra en el log, sin el correo (dato personal)
@Injectable()
export class TripEmailsListener
  implements OnModuleInit, EntitySubscriberInterface
{
  private readonly logger = new Logger(TripEmailsListener.name);
  private readonly pending = new AfterCommitQueue<PendingTripEmail>(
    'pendingTripEmails',
  );

  constructor(
    dataSource: DataSource,
    private readonly changes: RequestChangesRecorder,
    private readonly mailSender: MailSender,
    private readonly usersService: UsersService,
    private readonly tripsService: TripsService,
    private readonly viewerAccess: TripViewerAccessService,
    private readonly configService: ConfigService,
  ) {
    dataSource.subscribers.push(this);
  }

  onModuleInit(): void {
    this.changes.onRequestChanged((manager, { type, request }) => {
      const kind = KIND_BY_EVENT[type];
      if (kind) {
        this.pending.add(manager, {
          kind,
          requestId: request.id,
          tripId: request.tripId,
          passengerId: request.passengerId,
          pickupName: request.pickupName,
          pickupAt: request.pickupAt,
        });
      }
      return Promise.resolve();
    });
  }

  afterTransactionCommit({ queryRunner }: TransactionCommitEvent): void {
    for (const email of this.pending.take(queryRunner)) {
      void this.deliver(email);
    }
  }

  afterTransactionRollback({ queryRunner }: TransactionRollbackEvent): void {
    this.pending.take(queryRunner);
  }

  async deliver(email: PendingTripEmail): Promise<void> {
    try {
      const data = await this.mailDataOf(email);
      if (data === null) {
        return;
      }
      await this.mailSender.send(
        email.kind === 'seat_confirmed'
          ? buildSeatConfirmedMail(data)
          : buildTripFinishedMail(data),
      );
    } catch (error) {
      this.logger.error(
        `Could not send the ${email.kind} email of a seat request`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // Sin cuenta activa (la borró mientras tanto), no se envía
  private async mailDataOf(
    email: PendingTripEmail,
  ): Promise<TripMailData | null> {
    const [passenger, { trip }] = await Promise.all([
      this.usersService.findById(email.passengerId),
      this.tripsService.getById(email.tripId),
    ]);
    if (passenger?.deactivatedAt !== null) {
      return null;
    }
    // Su trayecto, no la casa del conductor (la misma regla que el viaje)
    const [driverNames, names] = await Promise.all([
      this.usersService.getNames([trip.driverId]),
      this.viewerAccess.namesFor(trip, passenger.id),
    ]);
    const { publicWebUrl } = this.configService.getOrThrow<MailConfig>('mail');
    return {
      to: passenger.email,
      language: passenger.language,
      passengerName: passenger.firstName,
      driverFirstName: firstName(
        driverNames.get(trip.driverId) ?? '',
        passenger.language,
      ),
      departureAt: trip.departureAt,
      originName: names.originName,
      destinationName: names.destinationName,
      pickupName: email.pickupName,
      pickupAt: email.pickupAt,
      requestUrl: `${publicWebUrl}/tabs/trips/requests/${email.requestId}`,
    };
  }
}

const KIND_BY_EVENT: Readonly<Partial<Record<string, TripEmailKind>>> = {
  'request.accepted': 'seat_confirmed',
  'request.completed': 'trip_finished',
};

// Sin nombre (cuenta borrada), «tu conductor» en su idioma
function firstName(name: string, language: AppLanguage): string {
  const fallback = translate(language, 'mail.trip.yourDriver');
  return name.trim().split(/\s+/)[0] || fallback;
}
