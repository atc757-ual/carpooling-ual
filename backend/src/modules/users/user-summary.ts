import type { AppLanguage } from '../../shared/i18n/app-language';
import { ProfileType, RegistrableProfile } from './profile-type';
import { TravelPreferences } from './travel-preferences';

// La media por rol solo se muestra a partir de 3 reseñas publicadas; con menos
// se indica «Nuevo conductor» o «Nuevo pasajero» (RF-22)
const MIN_RATINGS_FOR_AVERAGE = 3;

export interface RoleRatingSummary {
  averageRating: number | null;
  ratingCount: number;
}

interface UserRatingsSummary {
  driver: RoleRatingSummary;
  passenger: RoleRatingSummary;
}

export function toRoleRatingSummary(
  profile?: { averageRating?: number | null; ratingCount?: number } | null,
): RoleRatingSummary {
  const ratingCount = profile?.ratingCount ?? 0;
  return {
    averageRating:
      ratingCount >= MIN_RATINGS_FOR_AVERAGE
        ? (profile?.averageRating ?? null)
        : null,
    ratingCount,
  };
}

export function toUserRatingsSummary(user: {
  driverProfile?: {
    averageRating?: number | null;
    ratingCount?: number;
  } | null;
  passengerProfile?: {
    averageRating?: number | null;
    ratingCount?: number;
  } | null;
}): UserRatingsSummary {
  return {
    driver: toRoleRatingSummary(user.driverProfile),
    passenger: toRoleRatingSummary(user.passengerProfile),
  };
}

// Lo que ven los demás usuarios de un conductor o un pasajero (detalle del
// viaje, resultados de búsqueda y solicitudes de plaza)
export interface PublicUserProfile {
  id: string;
  // Solo el nombre de pila: los apellidos no se muestran a los demás
  name: string;
  avatarKey: string | null;
  preferences: TravelPreferences;
  driverRating: number | null;
}

// Lo que ven el uno del otro el conductor y cada pasajero aceptado de un
// viaje (GET /api/trips/{id}/participants/{userId}): el nombre completo, el
// correo y el «Sobre mí» (el teléfono no)
export interface ParticipantProfile {
  id: string;
  name: string;
  email: string;
  avatarKey: string | null;
  bio: string | null;
  preferences: TravelPreferences;
  ratings: UserRatingsSummary;
}

// Datos de la cuenta de un usuario (nunca el hash de la contraseña). Solo se
// devuelven al propio usuario (registro, login, /me, su GET /api/users/{id})
export interface UserSummary {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  // Opcional (NULL si no lo ha dado)
  phone: string | null;
  phoneVerified: boolean;
  // Si deja que la otra persona del viaje le llame (con el viaje en curso)
  sharePhone: boolean;
  language: AppLanguage;
  profiles: ProfileType[];
  // Tiene perfiles y un administrador los ha desactivado todos
  isAccessRevoked: boolean;
  // Administrador principal: el que gestiona a los demás administradores
  isPrincipalAdmin: boolean;
  // NULL hasta que elige con qué modo viaja (ver User.activeMode)
  activeMode: RegistrableProfile | null;
  // Margen horario por defecto de sus búsquedas, en minutos
  timeToleranceMin: number;
  avatarKey: string | null;
  bio: string | null;
  preferences: TravelPreferences;
  ratings: UserRatingsSummary;
}
