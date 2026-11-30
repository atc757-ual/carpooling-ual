import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './entities/user.entity';
import { UserConsent } from './entities/user-consent.entity';
import { Vehicle } from './entities/vehicle.entity';

// Lo del módulo users en «Descargar mis datos» (RGPD, arts. 15 y 20): la
// cuenta, sus perfiles, sus vehículos y el historial de consentimientos y
// aceptaciones. Nunca la contraseña (ni su huella) ni datos de otra persona
export interface UserDataExport {
  account: Record<string, unknown>;
  profiles: Record<string, unknown>;
  vehicles: Record<string, unknown>[];
  consents: Record<string, unknown>[];
}

@Injectable()
export class UserDataExportService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Vehicle) private readonly vehicles: Repository<Vehicle>,
    @InjectRepository(UserConsent)
    private readonly consents: Repository<UserConsent>,
  ) {}

  async exportForUser(userId: string): Promise<UserDataExport> {
    const user = await this.users.findOneOrFail({
      where: { id: userId },
      relations: { driverProfile: true, passengerProfile: true },
    });
    const [vehicles, consents] = await Promise.all([
      this.vehicles.find({
        where: { driverId: userId },
        order: { createdAt: 'ASC' },
      }),
      this.consents.find({ where: { userId }, order: { recordedAt: 'ASC' } }),
    ]);
    return {
      account: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        emailVerifiedAt: user.emailVerifiedAt,
        phone: user.phone,
        phoneVerifiedAt: user.phoneVerifiedAt,
        language: user.language,
        bio: user.bio,
        activeMode: user.activeMode,
        timeToleranceMin: user.timeToleranceMin,
        preferences: {
          conversation: user.conversationPreference,
          music: user.musicPreference,
          smoking: user.smokingPreference,
          pets: user.petsPreference,
        },
        hasAvatar: user.avatarKey !== null,
        termsAcceptedAt: user.termsAcceptedAt,
        createdAt: user.createdAt,
      },
      profiles: {
        driver: user.driverProfile
          ? {
              isActive: user.driverProfile.isActive,
              enrolledAt: user.driverProfile.enrolledAt,
              averageRating: user.driverProfile.averageRating,
              ratingCount: user.driverProfile.ratingCount,
              licenseDeclaredAt: user.driverProfile.licenseDeclaredAt,
            }
          : null,
        passenger: user.passengerProfile
          ? {
              isActive: user.passengerProfile.isActive,
              enrolledAt: user.passengerProfile.enrolledAt,
              averageRating: user.passengerProfile.averageRating,
              ratingCount: user.passengerProfile.ratingCount,
            }
          : null,
      },
      vehicles: vehicles.map((vehicle) => ({
        id: vehicle.id,
        plate: vehicle.plate,
        plateCountry: vehicle.plateCountry,
        brand: vehicle.brand,
        model: vehicle.model,
        color: vehicle.color,
        engine: vehicle.engine,
        capacity: vehicle.capacity,
        status: vehicle.status,
        createdAt: vehicle.createdAt,
      })),
      consents: consents.map((consent) => ({
        type: consent.type,
        action: consent.action,
        source: consent.source,
        documentVersion: consent.documentVersion,
        recordedAt: consent.recordedAt,
      })),
    };
  }
}
