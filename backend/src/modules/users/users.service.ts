import type { AppLanguage } from '../../shared/i18n/app-language';
import { DEFAULT_LANGUAGE } from '../../shared/i18n/app-language';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  In,
  IsNull,
  Not,
  Repository,
} from 'typeorm';
import { EventsService } from '../../events/events.service';
import { ProfileRequiredError } from '../../shared/auth/profile-required.error';
import { isUniqueViolation } from '../../shared/database/postgres-errors';
import { AvatarsService } from './avatars.service';
import { ConsentsService } from './consents.service';
import { DriverReadiness } from './driver-readiness';
import { DriverProfile } from './entities/driver-profile.entity';
import { PassengerProfile } from './entities/passenger-profile.entity';
import { AdminProfile } from './entities/admin-profile.entity';
import { User } from './entities/user.entity';
import { escapeLike } from './admin-user-filter';
import { TravelPreferencesService } from '../catalogs/travel-preferences.service';
import { TravelPreferenceNotOfferedError } from './errors/travel-preference-not-offered.error';
import { EmailAlreadyRegisteredError } from './errors/email-already-registered.error';
import { UserNotFoundError } from './errors/user-not-found.error';
import { PhoneNotVerifiedError } from './errors/phone-not-verified.error';
import { PROFILE_ENTITIES } from './profile-entities';
import { ProfileType } from './profile-type';
import type { TravelPreferences } from './travel-preferences';
import { FULL_NAME_SQL, fullName } from './user-name';
import {
  ParticipantProfile,
  PublicUserProfile,
  RoleRatingSummary,
  toRoleRatingSummary,
  toUserRatingsSummary,
  UserSummary,
} from './user-summary';
import { VehiclesService } from './vehicles.service';

// Lo que el usuario puede cambiar de su cuenta y su perfil público
// (PATCH /api/users/me)
interface AccountChanges {
  firstName?: string;
  lastName?: string;
  // null: lo quita (el teléfono es opcional)
  phone?: string | null;
  // Compartirlo en los viajes (pide el teléfono verificado)
  sharePhone?: boolean;
  // El de sus correos y avisos push (lo manda la app al cambiarlo)
  language?: AppLanguage;
  timeToleranceMin?: number;
  avatarKey?: string | null;
  bio?: string | null;
  preferences?: Partial<TravelPreferences>;
}

const DIRECT_ACCOUNT_FIELDS = [
  'firstName',
  'lastName',
  'phone',
  'language',
  'timeToleranceMin',
  'avatarKey',
  'bio',
] as const;

const PREFERENCE_COLUMN_MAP = [
  ['conversation', 'conversationPreference'],
  ['music', 'musicPreference'],
  ['smoking', 'smokingPreference'],
  ['pets', 'petsPreference'],
] as const;

interface CreateUserInput {
  firstName: string;
  lastName: string;
  email: string;
  // Llega ya convertida en hash: este service nunca ve contraseñas en claro
  passwordHash: string;
  profiles: ProfileType[];
  phone?: string | null;
  language?: AppLanguage;
  termsAcceptedAt?: Date;
  isEmailVerified?: boolean;
  // Solo el primer administrador (npm run create-admin)
  isPrincipalAdmin?: boolean;
}

type UserDeactivatingListener = (
  manager: EntityManager,
  userId: string,
) => Promise<void>;

type BeforeUserSummaryListener = (userId: string) => Promise<void>;

const PROFILE_RELATIONS = {
  driverProfile: true,
  passengerProfile: true,
  adminProfile: true,
};

const EMAIL_UNIQUE_CONSTRAINT = 'users_email_key';

// Capa de negocio del módulo users: crear y buscar usuarios correctamente.
// Es lo único que exporta el módulo; los demás módulos nunca usan sus tablas
// ni sus repositorios directamente.
@Injectable()
export class UsersService {
  private readonly deactivatingListeners: UserDeactivatingListener[] = [];
  private readonly deactivationChecks: UserDeactivatingListener[] = [];
  private readonly beforeSummaryListeners: BeforeUserSummaryListener[] = [];

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly vehiclesService: VehiclesService,
    private readonly avatarsService: AvatarsService,
    private readonly consentsService: ConsentsService,
    private readonly eventsService: EventsService,
    private readonly preferenceOptions: TravelPreferencesService,
  ) {}

  // Patrón observador: otros módulos (p. ej. requests) reaccionan en la misma
  // transacción cuando un usuario elimina su cuenta, sin acoplar users a ellos
  onUserDeactivating(listener: UserDeactivatingListener): void {
    this.deactivatingListeners.push(listener);
  }

  // Comprobaciones previas a la baja (p. ej. requests: sin viajes activos),
  // para avisar ANTES de enviar el código y no al final. Solo leen: lanzan un
  // error de negocio si la baja no es posible
  onDeactivationCheck(check: UserDeactivatingListener): void {
    this.deactivationChecks.push(check);
  }

  async assertCanDeactivate(userId: string): Promise<void> {
    for (const check of this.deactivationChecks) {
      const step = check(this.dataSource.manager, userId);
      await step; // NOSONAR: una comprobación detrás de otra
    }
  }

  // Patrón observador: p. ej. reputation publica las reseñas cuyo plazo de 7
  // días ya ha vencido antes de leer las medias del usuario
  onBeforeUserSummary(listener: BeforeUserSummaryListener): void {
    this.beforeSummaryListeners.push(listener);
  }

  async createWithProfiles(
    input: CreateUserInput,
    manager?: EntityManager,
  ): Promise<User> {
    try {
      return manager
        ? await this.insertUser(manager, input)
        : await this.dataSource.transaction((own) =>
            this.insertUser(own, input),
          );
    } catch (error) {
      if (isUniqueViolation(error, EMAIL_UNIQUE_CONSTRAINT)) {
        throw new EmailAlreadyRegisteredError(input.email);
      }
      throw error;
    }
  }

  private async insertUser(
    manager: EntityManager,
    input: CreateUserInput,
  ): Promise<User> {
    const termsAcceptedAt = input.termsAcceptedAt
      ? new Date(input.termsAcceptedAt)
      : null;
    const user = await manager.save(
      manager.create(User, {
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        passwordHash: input.passwordHash,
        phone: input.phone ?? null,
        language: input.language ?? DEFAULT_LANGUAGE,
        termsAcceptedAt,
        emailVerifiedAt: input.isEmailVerified ? new Date() : null,
      }),
    );
    const profiles = [...new Set(input.profiles)];
    await Promise.all(
      profiles.map((profile) => this.createProfile(manager, user.id, profile)),
    );
    if (input.isPrincipalAdmin) {
      await manager.update(
        AdminProfile,
        { userId: user.id },
        { isPrincipal: true },
      );
    }
    await this.eventsService.record(manager, {
      type: 'user.registered',
      sourceEntityId: user.id,
      payload: { profiles },
    });
    if (termsAcceptedAt !== null) {
      await this.consentsService.recordInitialConsents(
        manager,
        user.id,
        termsAcceptedAt,
      );
    }
    return manager.findOneOrFail(User, {
      where: { id: user.id },
      relations: PROFILE_RELATIONS,
    });
  }

  async changePassword(
    manager: EntityManager,
    userId: string,
    passwordHash: string,
  ): Promise<void> {
    await manager.update(User, { id: userId }, { passwordHash });
  }

  async markPhoneVerified(
    manager: EntityManager,
    userId: string,
    phoneVerifiedAt = new Date(),
  ): Promise<void> {
    await manager.update(User, { id: userId }, { phoneVerifiedAt });
    await this.eventsService.record(manager, {
      type: 'user.phone_verified',
      sourceEntityId: userId,
      payload: {},
    });
  }

  // Avisa a los suscriptores de que la cuenta deja de poder usarse: al darse
  // de baja o al inhabilitarla un administrador (AccountAccessService).
  // Bloquean si tiene viajes activos, cancelan sus solicitudes pendientes y
  // cierran sus sesiones, en la transacción de quien llama
  async notifyDeactivating(
    manager: EntityManager,
    userId: string,
  ): Promise<void> {
    for (const listener of this.deactivatingListeners) {
      const step = listener(manager, userId);
      await step; // NOSONAR: ejecución secuencial dentro de la misma transacción
    }
  }

  // Elimina (desactiva) la cuenta en una sola transacción: avisa antes a los
  // suscriptores (que bloquean si tiene viajes activos y cancelan sus
  // solicitudes pendientes), marca deactivated_at, retira los consentimientos
  // concedidos y registra user.deactivated
  async deactivateAccount(
    manager: EntityManager,
    userId: string,
  ): Promise<void> {
    const user = await manager.findOne(User, {
      where: { id: userId },
      lock: { mode: 'pessimistic_write' },
    });
    if (user?.deactivatedAt !== null) {
      throw new UserNotFoundError(userId);
    }
    await this.notifyDeactivating(manager, userId);
    const deactivatedAt = new Date();
    await manager.update(User, { id: userId }, { deactivatedAt });
    await this.consentsService.revokeGrantedOnAccountDeletion(
      manager,
      userId,
      deactivatedAt,
    );
    await this.eventsService.record(manager, {
      type: 'user.deactivated',
      sourceEntityId: userId,
      payload: {},
    });
  }

  findByEmailWithPassword(email: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .leftJoinAndSelect('user.driverProfile', 'driverProfile')
      .leftJoinAndSelect('user.passengerProfile', 'passengerProfile')
      .leftJoinAndSelect('user.adminProfile', 'adminProfile')
      .where('user.email = :email', { email })
      .getOne();
  }

  findByEmail(email: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { email },
      relations: PROFILE_RELATIONS,
    });
  }

  findById(id: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { id },
      relations: PROFILE_RELATIONS,
    });
  }

  // Acepta la declaración responsable vigente (o la versión indicada, que
  // tiene que ser la vigente): queda en user_consents con su versión y la
  // huella de su texto. La fecha de la primera se conserva en el perfil
  async declareDriverLicense(
    userId: string,
    version?: string,
  ): Promise<DriverReadiness> {
    const profile = await this.findActiveDriverProfile(userId);
    await this.consentsService.acceptDocument(userId, {
      type: 'driver_declaration',
      version,
      source: 'driver_setup',
    });
    if (!profile.hasLicenseDeclared) {
      await this.dataSource.getRepository(DriverProfile).update(userId, {
        hasLicenseDeclared: true,
        licenseDeclaredAt: new Date(),
      });
    }
    return this.getDriverReadiness(userId);
  }

  // Cambiar los datos de la propia cuenta y del perfil público. Solo registra
  // evento si algo cambia; el evento no lleva nombre, teléfono ni texto libre
  // («Sobre mí») por minimización, solo qué campos cambiaron y la tolerancia
  async updateMe(userId: string, changes: AccountChanges): Promise<void> {
    if (changes.avatarKey !== undefined && changes.avatarKey !== null) {
      await this.avatarsService.getActive(changes.avatarKey);
    }
    await this.dataSource.transaction(async (manager) => {
      const user = await manager.findOne(User, {
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (user?.deactivatedAt !== null) {
        throw new UserNotFoundError(userId);
      }
      const { update, changedFields } = buildAccountUpdate(user, changes);
      if (changedFields.length === 0) {
        return;
      }
      await this.assertPreferencesOffered(update);
      await manager.update(User, { id: userId }, update);
      if (changedFields.includes('phone')) {
        await manager.query(
          `DELETE FROM email_codes
            WHERE user_id = $1 AND purpose = 'phone_verification'`,
          [userId],
        );
      }
      await this.eventsService.record(manager, {
        type: 'user.updated',
        sourceEntityId: userId,
        payload: {
          changedFields,
          timeToleranceMin: update.timeToleranceMin ?? user.timeToleranceMin,
        },
      });
    });
  }

  // Puede publicar con la declaración al día (aceptada la versión de su último
  // cambio importante; tras uno, hay que volver a aceptarla) y un vehículo
  async getDriverReadiness(userId: string): Promise<DriverReadiness> {
    const profile = await this.findActiveDriverProfile(userId);
    const [activeVehicles, isDeclared] = await Promise.all([
      this.vehiclesService.countActive(userId),
      this.consentsService.isAccepted(userId, 'driver_declaration'),
    ]);
    return {
      hasLicenseDeclared: isDeclared,
      licenseDeclaredAt: profile.licenseDeclaredAt,
      activeVehicles,
      isReady: isDeclared && activeVehicles > 0,
    };
  }

  // La versión de la declaración del conductor si está al día (al iniciar un
  // viaje); null si no lo está
  driverDeclarationVersion(userId: string): Promise<string | null> {
    return this.consentsService.acceptedVersion(userId, 'driver_declaration');
  }

  async getPassengerPriority(userId: string): Promise<boolean> {
    const profile = await this.dataSource
      .getRepository(PassengerProfile)
      .findOneBy({ userId, isActive: true });
    if (profile === null) {
      throw new ProfileRequiredError(['passenger']);
    }
    return profile.hasHighPriority;
  }

  async grantPassengerPriority(
    manager: EntityManager,
    passengerIds: string[],
  ): Promise<void> {
    if (passengerIds.length === 0) {
      return;
    }
    await manager.update(
      PassengerProfile,
      { userId: In(passengerIds) },
      { hasHighPriority: true },
    );
  }

  async clearPassengerPriority(
    manager: EntityManager,
    passengerId: string,
  ): Promise<void> {
    await manager.update(
      PassengerProfile,
      { userId: passengerId },
      { hasHighPriority: false },
    );
  }

  // RF-22: actualiza la media y el número de reseñas publicadas del perfil de
  // conductor o de pasajero en la misma transacción en que se publica una reseña
  async setRoleRating(
    manager: EntityManager,
    {
      userId,
      role,
      rating,
    }: {
      userId: string;
      role: 'driver' | 'passenger';
      rating: RoleRatingSummary;
    },
  ): Promise<void> {
    const entity = role === 'driver' ? DriverProfile : PassengerProfile;
    await manager.update(
      entity,
      { userId },
      {
        averageRating: rating.averageRating,
        ratingCount: rating.ratingCount,
      },
    );
  }

  // Nombres completos de varios usuarios en UNA consulta (para las listas:
  // evita una consulta por cada fila). Para la administración y para quien
  // consulta sus propios datos
  async getNames(userIds: string[]): Promise<Map<string, string>> {
    const users = await this.usersRepository.find({
      select: { id: true, firstName: true, lastName: true },
      where: { id: In([...new Set(userIds)]) },
    });
    return new Map(users.map((user) => [user.id, fullName(user)]));
  }

  // Nombre de pila y teléfono de los que deciden compartirlo (y lo tienen
  // verificado con el código del SMS), en UNA consulta. Solo para quien puede
  // verlo según la Política de privacidad: el conductor y los pasajeros
  // aceptados de un viaje
  async getSharedPhones(
    userIds: string[],
  ): Promise<Map<string, { name: string; phone: string }>> {
    const uniqueIds = [...new Set(userIds)];
    if (uniqueIds.length === 0) {
      return new Map();
    }
    const users = await this.usersRepository.find({
      select: { id: true, firstName: true, phone: true },
      where: {
        id: In(uniqueIds),
        phone: Not(IsNull()),
        phoneVerifiedAt: Not(IsNull()),
        sharePhone: true,
      },
    });
    return new Map(
      users.map(({ id, firstName, phone }) => [
        id,
        { name: firstName, phone: phone ?? '' },
      ]),
    );
  }

  // Ids de los usuarios cuyo nombre o correo contiene el texto, sin
  // distinguir mayúsculas (p. ej. para buscar viajes por conductor)
  async findIdsBySearch(search: string): Promise<string[]> {
    const pattern = `%${escapeLike(search)}%`;
    const users = await this.usersRepository
      .createQueryBuilder('user')
      .select('user.id', 'id')
      .where(`${FULL_NAME_SQL} ILIKE :pattern OR user.email ILIKE :pattern`, {
        pattern,
      })
      .getRawMany<{ id: string }>();
    return users.map(({ id }) => id);
  }

  // Perfil público (nombre de pila, avatar y preferencias) de varios usuarios en UNA
  // sola consulta, para viajes, resultados de matching y solicitudes
  async getPublicProfiles(
    userIds: string[],
  ): Promise<Map<string, PublicUserProfile>> {
    const uniqueIds = [...new Set(userIds)];
    if (uniqueIds.length === 0) {
      return new Map();
    }
    const users = await this.usersRepository.find({
      select: {
        id: true,
        firstName: true,
        avatarKey: true,
        conversationPreference: true,
        musicPreference: true,
        smokingPreference: true,
        petsPreference: true,
        driverProfile: { averageRating: true, ratingCount: true },
      },
      relations: { driverProfile: true },
      where: { id: In(uniqueIds) },
    });
    return new Map(users.map((user) => [user.id, toPublicProfile(user)]));
  }

  // Lo que ve del otro el conductor o un pasajero aceptado de un viaje
  // (quién puede verlo lo comprueba quien llama). UserNotFoundError si no
  // existe o desactivó su cuenta
  async getParticipantProfile(id: string): Promise<ParticipantProfile> {
    const user = await this.findById(id);
    if (user?.deactivatedAt !== null) {
      throw new UserNotFoundError(id);
    }
    return {
      id: user.id,
      name: fullName(user),
      email: user.email,
      avatarKey: user.avatarKey ?? null,
      bio: user.bio ?? null,
      preferences: toTravelPreferences(user),
      ratings: toUserRatingsSummary(user),
    };
  }

  hasActiveAdmin(): Promise<boolean> {
    return this.dataSource
      .getRepository(User)
      .createQueryBuilder('u')
      .innerJoin('u.adminProfile', 'admin', 'admin.isActive = true')
      .where('u.deactivatedAt IS NULL')
      .getExists();
  }

  async getActiveAdminIds(manager: EntityManager): Promise<string[]> {
    const admins = await manager
      .createQueryBuilder(User, 'u')
      .select('u.id', 'id')
      .innerJoin('u.adminProfile', 'admin', 'admin.isActive = true')
      .where('u.deactivatedAt IS NULL')
      .setLock('for_key_share', undefined, ['u'])
      .getRawMany<{ id: string }>();
    return admins.map(({ id }) => id);
  }

  // Datos de la cuenta de un usuario (GET /api/users/me, GET /api/users/{id})
  async getSummary(id: string): Promise<UserSummary> {
    await Promise.all(
      this.beforeSummaryListeners.map((listener) => listener(id)),
    );
    const user = await this.findById(id);
    if (user?.deactivatedAt !== null) {
      throw new UserNotFoundError(id);
    }
    return {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone,
      phoneVerified: user.phoneVerifiedAt !== null,
      sharePhone: user.sharePhone,
      language: user.language,
      profiles: this.getActiveProfiles(user),
      isAccessRevoked: this.isAccessRevoked(user),
      isPrincipalAdmin: user.adminProfile?.isPrincipal ?? false,
      activeMode: user.activeMode,
      timeToleranceMin: user.timeToleranceMin,
      avatarKey: user.avatarKey,
      bio: user.bio,
      preferences: toTravelPreferences(user),
      ratings: toUserRatingsSummary(user),
    };
  }

  // Si tiene perfiles y todos están desactivados: solo un administrador puede
  // desactivarlos. Una cuenta que aún no ha elegido perfil no está en este caso
  isAccessRevoked(user: User): boolean {
    const profiles = [
      user.driverProfile,
      user.passengerProfile,
      user.adminProfile,
    ].filter((profile) => profile !== null && profile !== undefined);
    return profiles.length > 0 && profiles.every(({ isActive }) => !isActive);
  }

  getActiveProfiles(user: User): ProfileType[] {
    const profiles: [ProfileType, { isActive: boolean } | null | undefined][] =
      [
        ['driver', user.driverProfile],
        ['passenger', user.passengerProfile],
        ['admin', user.adminProfile],
      ];
    return profiles
      .filter(([, profile]) => profile?.isActive === true)
      .map(([type]) => type);
  }

  private async findActiveDriverProfile(
    userId: string,
  ): Promise<DriverProfile> {
    const profile = await this.dataSource
      .getRepository(DriverProfile)
      .findOneBy({ userId, isActive: true });
    if (profile === null) {
      throw new ProfileRequiredError(['driver']);
    }
    return profile;
  }

  private async createProfile(
    manager: EntityManager,
    userId: string,
    profile: ProfileType,
  ): Promise<void> {
    await manager.save(manager.create(PROFILE_ENTITIES[profile], { userId }));
  }

  // Solo se eligen opciones que se ofrecen; quien ya tenía una la conserva
  // aunque el panel la desactive (aquí solo llegan las que cambian)
  // (las cuatro a la vez)
  private async assertPreferencesOffered(update: Partial<User>): Promise<void> {
    const chosen = PREFERENCE_COLUMN_MAP.flatMap(([preference, column]) => {
      const value = update[column];
      return typeof value === 'string' ? [{ preference, value }] : [];
    });
    const offered = await Promise.all(
      chosen.map(({ preference, value }) =>
        this.preferenceOptions.isOffered(preference, value),
      ),
    );
    const rejected = chosen.find((_, index) => !offered[index]);
    if (rejected !== undefined) {
      throw new TravelPreferenceNotOfferedError(
        rejected.preference,
        rejected.value,
      );
    }
  }
}

function toTravelPreferences(user: User): TravelPreferences {
  return {
    conversation: user.conversationPreference ?? null,
    music: user.musicPreference ?? null,
    smoking: user.smokingPreference ?? null,
    pets: user.petsPreference ?? null,
  };
}

function toPublicProfile(user: User): PublicUserProfile {
  return {
    id: user.id,
    name: user.firstName,
    avatarKey: user.avatarKey ?? null,
    preferences: toTravelPreferences(user),
    driverRating: toRoleRatingSummary(user.driverProfile).averageRating,
  };
}

// Si comparte el teléfono después del cambio: cambiar o quitar el número deja
// de compartirlo (el nuevo no está verificado), y empezar a compartirlo pide
// el teléfono verificado
function resolveSharePhone(
  user: User,
  changes: AccountChanges,
  isPhoneChanged: boolean,
): boolean {
  if (changes.sharePhone === true) {
    if (
      isPhoneChanged ||
      user.phone === null ||
      user.phoneVerifiedAt === null
    ) {
      throw new PhoneNotVerifiedError();
    }
    return true;
  }
  if (isPhoneChanged || changes.sharePhone === false) {
    return false;
  }
  return user.sharePhone;
}

function buildAccountUpdate(
  user: User,
  changes: AccountChanges,
): { update: Partial<User>; changedFields: string[] } {
  const changedDirect = DIRECT_ACCOUNT_FIELDS.filter(
    (field) => changes[field] !== undefined && changes[field] !== user[field],
  );
  const update: Partial<User> = Object.fromEntries(
    changedDirect.map((field) => [field, changes[field]]),
  );
  const changedFields: string[] = [...changedDirect];
  const isPhoneChanged = changedDirect.includes('phone');
  if (isPhoneChanged) {
    update.phoneVerifiedAt = null;
  }
  const nextSharePhone = resolveSharePhone(user, changes, isPhoneChanged);
  if (nextSharePhone !== user.sharePhone) {
    update.sharePhone = nextSharePhone;
    changedFields.push('sharePhone');
  }

  if (changes.preferences !== undefined) {
    let preferencesChanged = false;
    for (const [key, column] of PREFERENCE_COLUMN_MAP) {
      const nextValue = changes.preferences[key];
      if (nextValue !== undefined && nextValue !== user[column]) {
        (update as Record<string, unknown>)[column] = nextValue;
        preferencesChanged = true;
      }
    }
    if (preferencesChanged) {
      changedFields.push('preferences');
    }
  }
  return { update, changedFields };
}
