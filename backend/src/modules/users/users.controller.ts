import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Patch,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiExtraModels,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import type { Response } from 'express';
import type { AccessTokenPayload } from '../../shared/auth/access-token-payload';
import { CurrentUser } from '../../shared/auth/current-user.decorator';
import { ProfileRequiredError } from '../../shared/auth/profile-required.error';
import { Profiles } from '../../shared/auth/profiles.decorator';
import { ApiErrorResponses } from '../../shared/http/api-error-responses.decorator';
import { allowedParam, uuidParam } from '../../shared/http/validation';
import {
  ApiPaginatedResponse,
  setPaginationHeaders,
} from '../../shared/pagination/paginated';
import {
  DriverStatusResource,
  toDriverStatusResource,
} from './dto/driver-status.resource';
import { AcceptDriverDeclarationDto } from './dto/accept-driver-declaration.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { SetActiveModeDto } from './dto/set-active-mode.dto';
import { SetLocationConsentDto } from './dto/set-location-consent.dto';
import { UpdateMeDto } from './dto/update-me.dto';
import { SetProfileActiveDto } from './dto/set-profile-active.dto';
import {
  toUserAdminResource,
  UserAdminResource,
} from './dto/user-admin.resource';
import {
  toUserConsentsResource,
  UserConsentsResource,
} from './dto/user-consents.resource';
import { toUserResource, UserResource } from './dto/user.resource';
import { ConsentsService } from './consents.service';
import { PROFILE_TYPES, REGISTRABLE_PROFILES } from './profile-type';
import type { ProfileType, RegistrableProfile } from './profile-type';
import { UserProfilesService } from './user-profiles.service';
import { UsersService } from './users.service';

const AUTH_ERRORS = {
  [HttpStatus.UNAUTHORIZED]: ['INVALID_ACCESS_TOKEN', 'ACCESS_TOKEN_EXPIRED'],
};

// Capa API de users. Todas sus rutas exigen token (protección global)
@ApiTags('users')
@ApiBearerAuth()
@ApiExtraModels(UserResource, UserAdminResource)
@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly userProfiles: UserProfilesService,
    private readonly consentsService: ConsentsService,
  ) {}

  // RF-21: qué le falta al conductor para poder publicar viajes
  @Get('me/driver-status')
  @Profiles('driver')
  @ApiOperation({
    summary: 'Get my driver status',
    description:
      'Whether the driver can publish trips (RF-21): responsible declaration accepted and at least one active vehicle.',
  })
  @ApiOkResponse({ type: DriverStatusResource })
  @ApiErrorResponses({
    ...AUTH_ERRORS,
    [HttpStatus.FORBIDDEN]: ['PROFILE_REQUIRED'],
  })
  async getDriverStatus(
    @CurrentUser() currentUser: AccessTokenPayload,
  ): Promise<DriverStatusResource> {
    return toDriverStatusResource(
      await this.usersService.getDriverReadiness(currentUser.sub),
    );
  }

  // RF-21: declaración responsable (licencia en vigor y vehículos aptos), un
  // documento versionado (GET /api/legal-documents/driver_declaration). PUT
  // porque es idempotente: repetirla no cambia nada (se conserva la primera
  // fecha)
  @Put('me/driver-declaration')
  @Profiles('driver')
  @ApiOperation({
    summary: 'Accept the driver responsible declaration',
    description:
      'Accepts the current version of the driver responsible declaration (RF-21): a valid driving licence and sharing trips without profit (compulsory insurance and the roadworthiness test, ITV, are declared with each vehicle). It is recorded with its version and the hash of its text. After a major change of the declaration the driver must accept it again to publish. Idempotent: the date of the first declaration is kept.',
  })
  @ApiOkResponse({ type: DriverStatusResource })
  @ApiErrorResponses({
    ...AUTH_ERRORS,
    [HttpStatus.FORBIDDEN]: ['PROFILE_REQUIRED'],
    [HttpStatus.CONFLICT]: ['LEGAL_DOCUMENT_OUTDATED'],
  })
  async declareDriverLicense(
    @CurrentUser() currentUser: AccessTokenPayload,
    @Body() body: AcceptDriverDeclarationDto,
  ): Promise<DriverStatusResource> {
    return toDriverStatusResource(
      await this.usersService.declareDriverLicense(
        currentUser.sub,
        body.version,
      ),
    );
  }

  // Elegir modo después de registrarse: el propio usuario activa el perfil de
  // conductor o de pasajero (sin @Profiles: aún no tiene ninguno). PUT porque
  // es idempotente. El token de acceso lleva los perfiles: el cliente debe
  // renovarlo (POST /api/auth/refresh) para recibir uno con el perfil nuevo
  @Put('me/profiles/:profile')
  @ApiOperation({
    summary: 'Choose my mode (activate my driver or passenger profile)',
    description:
      'After registering, users activate the driver and/or passenger profile themselves. Idempotent. A profile deactivated by an administrator cannot be reactivated by the user (RF-25). Refresh the access token afterwards to get the new profile in it.',
  })
  @ApiParam({ name: 'profile', enum: REGISTRABLE_PROFILES })
  @ApiOkResponse({ type: UserResource })
  @ApiErrorResponses({
    ...AUTH_ERRORS,
    [HttpStatus.BAD_REQUEST]: ['VALIDATION_FAILED'],
    [HttpStatus.NOT_FOUND]: ['USER_NOT_FOUND'],
    [HttpStatus.CONFLICT]: ['PROFILE_DEACTIVATED_BY_ADMIN'],
  })
  async activateOwnProfile(
    @CurrentUser() currentUser: AccessTokenPayload,
    @Param('profile', allowedParam('profile', REGISTRABLE_PROFILES))
    profile: RegistrableProfile,
  ): Promise<UserResource> {
    await this.userProfiles.activateOwnProfile(currentUser.sub, profile);
    return toUserResource(await this.usersService.getSummary(currentUser.sub));
  }

  // Mi propia cuenta y perfil público
  @Get('me')
  @ApiOperation({
    summary: 'Get my account and public profile',
    description:
      'Account details, public profile (avatar, bio and travel preferences) and active profiles of the authenticated user.',
  })
  @ApiOkResponse({ type: UserResource })
  @ApiErrorResponses({
    ...AUTH_ERRORS,
    [HttpStatus.NOT_FOUND]: ['USER_NOT_FOUND'],
  })
  async getMe(
    @CurrentUser() currentUser: AccessTokenPayload,
  ): Promise<UserResource> {
    return toUserResource(await this.usersService.getSummary(currentUser.sub));
  }

  // Cambiar los datos de la propia cuenta y del perfil público: nombre,
  // teléfono, tolerancia horaria, avatar, «Sobre mí» y preferencias de viaje
  // (el correo no se cambia). PATCH: solo los campos que llegan
  @Patch('me')
  @ApiOperation({
    summary: 'Change my account details',
    description:
      'Name, phone (optional: null removes it), whether I share it on my trips, default time margin of my searches, avatar, bio and travel preferences; only the fields sent change. The email cannot be changed.',
  })
  @ApiOkResponse({ type: UserResource })
  @ApiErrorResponses({
    ...AUTH_ERRORS,
    [HttpStatus.BAD_REQUEST]: ['VALIDATION_FAILED'],
    [HttpStatus.NOT_FOUND]: ['USER_NOT_FOUND', 'AVATAR_NOT_FOUND'],
    [HttpStatus.CONFLICT]: ['PHONE_NOT_VERIFIED'],
  })
  async updateMe(
    @CurrentUser() currentUser: AccessTokenPayload,
    @Body() dto: UpdateMeDto,
  ): Promise<UserResource> {
    await this.usersService.updateMe(currentUser.sub, dto);
    return toUserResource(await this.usersService.getSummary(currentUser.sub));
  }

  // Cambiar el modo con el que se viaja (quien tiene los dos perfiles). Se
  // guarda en el servidor para que sea el mismo en todos sus dispositivos
  @Put('me/active-mode')
  @ApiOperation({
    summary: 'Change the mode I travel with',
    description:
      'Passenger or driver, among my active profiles. Kept on the server so that it is the same on every device. Idempotent.',
  })
  @ApiOkResponse({ type: UserResource })
  @ApiErrorResponses({
    ...AUTH_ERRORS,
    [HttpStatus.BAD_REQUEST]: ['VALIDATION_FAILED'],
    [HttpStatus.FORBIDDEN]: ['PROFILE_REQUIRED'],
    [HttpStatus.NOT_FOUND]: ['USER_NOT_FOUND'],
  })
  async setActiveMode(
    @CurrentUser() currentUser: AccessTokenPayload,
    @Body() dto: SetActiveModeDto,
  ): Promise<UserResource> {
    await this.userProfiles.setActiveMode(currentUser.sub, dto.mode);
    return toUserResource(await this.usersService.getSummary(currentUser.sub));
  }

  // RGPD: estado actual de cada consentimiento (condiciones, privacidad y
  // ubicación) y su historial completo con huella SHA-256
  @Get('me/consents')
  @ApiOperation({
    summary: 'Get my consents and their audit history',
    description:
      'GDPR proof of consent: current state of each consent type (terms, privacy and location) and the append-only history of granted and revoked records with their SHA-256 fingerprint.',
  })
  @ApiOkResponse({ type: UserConsentsResource })
  @ApiErrorResponses({
    ...AUTH_ERRORS,
    [HttpStatus.NOT_FOUND]: ['USER_NOT_FOUND'],
  })
  async getMyConsents(
    @CurrentUser() currentUser: AccessTokenPayload,
  ): Promise<UserConsentsResource> {
    return toUserConsentsResource(
      await this.consentsService.getMyConsents(currentUser.sub),
    );
  }

  // RGPD: registrar que el usuario ha concedido o retirado el permiso de
  // ubicación desde la app. PUT porque repetir el mismo estado no añade otra
  // fila idéntica seguida
  @Put('me/consents/location')
  @ApiOperation({
    summary: 'Record my location consent (granted or revoked)',
    description:
      'Appends a location consent record when the state changes and returns the updated consents view. Granting accepts the current version of the location document (LEGAL_DOCUMENT_OUTDATED if another version is sent); revoking withdraws the last granted one.',
  })
  @ApiOkResponse({ type: UserConsentsResource })
  @ApiErrorResponses({
    ...AUTH_ERRORS,
    [HttpStatus.BAD_REQUEST]: ['VALIDATION_FAILED'],
    [HttpStatus.NOT_FOUND]: ['USER_NOT_FOUND'],
    [HttpStatus.CONFLICT]: ['LEGAL_DOCUMENT_OUTDATED'],
  })
  async setLocationConsent(
    @CurrentUser() currentUser: AccessTokenPayload,
    @Body() dto: SetLocationConsentDto,
  ): Promise<UserConsentsResource> {
    return toUserConsentsResource(
      await this.consentsService.recordLocationConsent(currentUser.sub, dto),
    );
  }

  // --- Administrador (RF-25, CU-13)

  @Get()
  @Profiles('admin')
  @ApiOperation({
    summary: 'List users',
    description:
      'RF-25. With all their profiles, active or not; ordered by name. search looks in the name or the email.',
  })
  @ApiPaginatedResponse(UserAdminResource)
  @ApiErrorResponses({
    ...AUTH_ERRORS,
    [HttpStatus.BAD_REQUEST]: ['VALIDATION_FAILED'],
    [HttpStatus.FORBIDDEN]: ['PROFILE_REQUIRED'],
  })
  async list(
    @Query() query: ListUsersQueryDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<UserAdminResource[]> {
    const page = await this.userProfiles.list({ search: query.search }, query);
    setPaginationHeaders(response, page);
    return page.items.map(toUserAdminResource);
  }

  // Idempotente (PUT): pedir el estado que ya tiene no cambia nada
  @Put(':id/profiles/:profile')
  @Profiles('admin')
  @ApiOperation({
    summary: 'Activate or deactivate a profile of a user',
    description:
      'RF-25. Activating a profile the user does not have grants it (a granted driver profile still needs the driver declaration and a vehicle to publish trips). For the admin profile, deactivating removes it. Only the principal administrator can grant or remove the admin profile or change any profile of another administrator, and nobody can remove their own admin profile. Deactivating a profile closes all the sessions of the user.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'profile', enum: PROFILE_TYPES })
  @ApiOkResponse({ type: UserAdminResource })
  @ApiErrorResponses({
    ...AUTH_ERRORS,
    [HttpStatus.BAD_REQUEST]: ['VALIDATION_FAILED'],
    [HttpStatus.FORBIDDEN]: ['PROFILE_REQUIRED', 'PRINCIPAL_ADMIN_REQUIRED'],
    [HttpStatus.NOT_FOUND]: ['USER_NOT_FOUND'],
    [HttpStatus.CONFLICT]: ['CANNOT_CHANGE_OWN_ADMIN'],
  })
  async setProfileActive(
    @CurrentUser() admin: AccessTokenPayload,
    @Param('id', uuidParam('id')) id: string,
    @Param('profile', allowedParam('profile', PROFILE_TYPES))
    profile: ProfileType,
    @Body() dto: SetProfileActiveDto,
  ): Promise<UserAdminResource> {
    await this.userProfiles.setProfileActive(admin.sub, {
      userId: id,
      profile,
      isActive: dto.isActive,
      reason: dto.reason,
    });
    return toUserAdminResource(await this.userProfiles.getAdminView(id));
  }

  // --- Usuario o administrador

  // Un usuario puede ver sus propios datos; un administrador, los de
  // cualquiera, con todos sus perfiles (RNF-04, RF-25). Primero se comprueba
  // el permiso y DESPUÉS se busca: así quien no es admin recibe siempre 403,
  // exista o no ese id, y no puede averiguar qué ids existen
  @Get(':id')
  @ApiOperation({
    summary: 'Get a user',
    description:
      'Users get their own data (User); administrators get any user with all their profiles (UserAdmin).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({
    schema: {
      oneOf: [
        { $ref: getSchemaPath(UserResource) },
        { $ref: getSchemaPath(UserAdminResource) },
      ],
    },
  })
  @ApiErrorResponses({
    ...AUTH_ERRORS,
    [HttpStatus.BAD_REQUEST]: ['VALIDATION_FAILED'],
    [HttpStatus.FORBIDDEN]: ['PROFILE_REQUIRED'],
    [HttpStatus.NOT_FOUND]: ['USER_NOT_FOUND'],
  })
  async getUser(
    @Param('id', uuidParam('id')) id: string,
    @CurrentUser() currentUser: AccessTokenPayload,
  ): Promise<UserResource | UserAdminResource> {
    if (currentUser.profiles.includes('admin')) {
      return toUserAdminResource(await this.userProfiles.getAdminView(id));
    }
    if (currentUser.sub !== id) {
      throw new ProfileRequiredError(['admin']);
    }
    return toUserResource(await this.usersService.getSummary(id));
  }
}
