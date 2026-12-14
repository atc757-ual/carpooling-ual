import { APP_LANGUAGES } from '../../../shared/i18n/app-language';
import type { AppLanguage } from '../../../shared/i18n/app-language';
import { ApiProperty } from '@nestjs/swagger';
import { API_PREFIX } from '../../../app.setup';
import {
  ProfileType,
  REGISTRABLE_PROFILES,
  RegistrableProfile,
} from '../profile-type';
import { UserSummary } from '../user-summary';
import { TravelPreferencesResource } from './travel-preferences.resource';

class RoleRatingResource {
  @ApiProperty({
    type: Number,
    nullable: true,
    minimum: 1,
    maximum: 5,
    example: 4.8,
    description:
      'Average rating (1–5) when the user has at least 3 published reviews in this role; null otherwise ("New driver" / "New passenger")',
  })
  averageRating: number | null;

  @ApiProperty({
    minimum: 0,
    example: 5,
    description: 'Number of published reviews received in this role',
  })
  ratingCount: number;
}

export class UserRatingsResource {
  @ApiProperty({ type: RoleRatingResource })
  driver: RoleRatingResource;

  @ApiProperty({ type: RoleRatingResource })
  passenger: RoleRatingResource;
}

// Recurso TMF630 User: con @type, id y href (enlace al propio recurso,
// GET /api/users/{id}). Pertenece al módulo users; auth lo reutiliza en el
// registro y en /me. Es una clase para que OpenAPI pueda describirlo
export class UserResource {
  @ApiProperty({ enum: ['User'] })
  '@type': 'User';

  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: '/api/users/0b6f8a52-3c1e-4f7a-9d2b-5e8c1a4f7b90' })
  href: string;

  @ApiProperty({ example: 'Ana María' })
  firstName: string;

  @ApiProperty({ example: 'García de la Fuente' })
  lastName: string;

  @ApiProperty({ example: 'ana@ual.es' })
  email: string;

  // Este recurso solo se devuelve al propio usuario (ver UserSummary)
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'International format (E.164); null if the user has not given one (it is optional)',
    example: '+34600123456',
  })
  phone: string | null;

  @ApiProperty({
    description:
      'Whether the current phone number has been verified by SMS (false if unverified or if the user has no phone)',
    example: false,
  })
  phoneVerified: boolean;

  @ApiProperty({
    description:
      'Whether the other person of my trips can call me while the trip is in progress (only with a verified phone; off by default)',
    example: false,
  })
  sharePhone: boolean;

  @ApiProperty({
    enum: APP_LANGUAGES,
    description: 'Language of my emails and push notifications',
    example: 'es',
  })
  language: AppLanguage;

  @ApiProperty({
    enum: ['driver', 'passenger', 'admin'],
    isArray: true,
    example: ['driver', 'passenger'],
  })
  profiles: ProfileType[];

  @ApiProperty({
    description:
      'True when the user has profiles and an administrator has deactivated all of them',
    example: false,
  })
  isAccessRevoked: boolean;

  @ApiProperty({
    description:
      'Whether I am the principal administrator, the only one who manages the other administrators (RF-25)',
    example: false,
  })
  isPrincipalAdmin: boolean;

  @ApiProperty({
    enum: REGISTRABLE_PROFILES,
    nullable: true,
    description:
      'The mode the user travels with now, the same on every device; null until chosen',
    example: 'passenger',
  })
  activeMode: RegistrableProfile | null;

  @ApiProperty({
    description:
      'Default time margin of my searches, in minutes (± around the time)',
    example: 15,
  })
  timeToleranceMin: number;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Chosen avatar from the platform catalogue; null shows initials',
    example: 'sun',
  })
  avatarKey: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Public "About me" (20–200 characters when filled); null if empty',
    example:
      'Conductora habitual desde Roquetas de Mar al campus de La Cañada.',
  })
  bio: string | null;

  @ApiProperty({ type: TravelPreferencesResource })
  preferences: TravelPreferencesResource;

  @ApiProperty({ type: UserRatingsResource })
  ratings: UserRatingsResource;
}

export function userHref(id: string): string {
  return `/${API_PREFIX}/users/${id}`;
}

export function toUserResource(user: UserSummary): UserResource {
  return {
    '@type': 'User',
    id: user.id,
    href: userHref(user.id),
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    phone: user.phone,
    phoneVerified: user.phoneVerified,
    sharePhone: user.sharePhone,
    language: user.language,
    profiles: user.profiles,
    isAccessRevoked: user.isAccessRevoked,
    isPrincipalAdmin: user.isPrincipalAdmin,
    activeMode: user.activeMode,
    timeToleranceMin: user.timeToleranceMin,
    avatarKey: user.avatarKey,
    bio: user.bio,
    preferences: user.preferences,
    ratings: user.ratings,
  };
}
