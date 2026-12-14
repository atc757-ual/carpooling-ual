import type { AppLanguage } from '../services/ui/language.service';
// Usuario de la plataforma tal como lo devuelve la API (recurso TMF630 User)
import { TimeToleranceMin, TravelPreferences } from './travel-preferences.model';

export type Profile = 'driver' | 'passenger' | 'admin';

export interface RoleRating {
  averageRating: number | null;
  ratingCount: number;
}

export interface UserRatings {
  driver: RoleRating;
  passenger: RoleRating;
}

export interface User {
  '@type': 'User';
  id: string;
  href: string;
  firstName: string;
  lastName: string;
  email: string;
  // Formato internacional (+34600123456); opcional (null si no lo ha dado)
  phone: string | null;
  phoneVerified?: boolean;
  // Si deja que quien viaja con él le llame con el viaje en curso
  sharePhone?: boolean;
  // El de sus correos y sus push: el que eligió en la app
  language?: AppLanguage;
  profiles: Profile[];
  // Un administrador le ha desactivado todos sus perfiles
  isAccessRevoked?: boolean;
  // El administrador que gestiona a los demás administradores (RF-25)
  isPrincipalAdmin?: boolean;
  // Modo con el que viaja ahora, el mismo en todos sus dispositivos; null
  // hasta que lo cambia por primera vez
  activeMode: 'passenger' | 'driver' | null;
  timeToleranceMin?: number;
  avatarKey?: string | null;
  bio?: string | null;
  preferences?: TravelPreferences;
  ratings?: UserRatings;
}

// Cuerpo de PATCH /api/users/me
export interface UpdateMeRequest {
  firstName?: string;
  lastName?: string;
  // null (o vacío) lo quita: el teléfono es opcional
  phone?: string | null;
  // Compartirlo en los viajes (pide el teléfono verificado)
  sharePhone?: boolean;
  // El de sus correos y sus push (lo manda LanguageSyncService)
  language?: AppLanguage;
  timeToleranceMin?: TimeToleranceMin;
  avatarKey?: string | null;
  bio?: string | null;
  preferences?: Partial<TravelPreferences>;
}
