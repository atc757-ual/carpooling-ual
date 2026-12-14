import { initAppTranslations } from '../../../core/i18n/testing-transloco';
import { AdminUserDetail } from '../../../core/models/admin-user.model';
import {
  permissionNote,
  profileMessage,
  profileRows,
  profileToast,
  Viewer,
} from './admin-user-profiles';

const PRINCIPAL: Viewer = { id: 'principal', isPrincipalAdmin: true };
const OTHER_ADMIN: Viewer = { id: 'admin-2', isPrincipalAdmin: false };

const DETAIL = {
  id: 'u1',
  name: 'Lucía Cortés',
  profiles: [
    { profile: 'driver', isActive: true },
    { profile: 'passenger', isActive: false },
  ],
  ratings: { driver: { average: 4.5, count: 4 }, passenger: null },
} as AdminUserDetail;
const ADMIN: AdminUserDetail = { ...DETAIL, profiles: [{ profile: 'admin', isActive: true }] };

describe('profileRows', () => {
  beforeEach(() => initAppTranslations());

  it('offers disabling or enabling the own profiles and granting admin', () => {
    expect(
      profileRows(DETAIL, PRINCIPAL).map(({ profile, actionText, rating }) => [
        profile,
        actionText,
        rating,
      ]),
    ).toEqual([
      ['driver', 'Inhabilitar', '4,5 de 5 · 4 valoraciones'],
      ['passenger', 'Habilitar', 'Sin valoraciones'],
      ['admin', 'Conceder', null],
    ]);
  });

  it('always lists the three profiles and offers granting the missing ones', () => {
    const rows = profileRows(
      { ...DETAIL, profiles: [{ profile: 'admin', isActive: true }] },
      PRINCIPAL,
    );

    expect(
      rows.map(({ profile, stateText, actionText }) => [profile, stateText, actionText]),
    ).toEqual([
      ['driver', 'No lo tiene', 'Conceder'],
      ['passenger', 'No lo tiene', 'Conceder'],
      ['admin', 'Activo', 'Revocar'],
    ]);
  });

  // Conductor, pasajero y administrador
  it.each([
    ['the principal, to a user', DETAIL, PRINCIPAL, [true, true, true]],
    ['the principal, to an administrator', ADMIN, PRINCIPAL, [true, true, true]],
    ['the principal, to themselves', ADMIN, { ...PRINCIPAL, id: 'u1' }, [true, true, false]],
    ['another administrator, to a user', DETAIL, OTHER_ADMIN, [true, true, false]],
    ['another administrator, to an administrator', ADMIN, OTHER_ADMIN, [false, false, false]],
    [
      'another administrator, to themselves',
      ADMIN,
      { ...OTHER_ADMIN, id: 'u1' },
      [true, true, false],
    ],
  ])('offers only what can be changed: %s', (_case, detail, viewer, expected) => {
    expect(profileRows(detail, viewer).map(({ canChange }) => canChange)).toEqual(expected);
  });
});

describe('permissionNote', () => {
  it('says why some actions are missing, only when they are', () => {
    expect(permissionNote(ADMIN, PRINCIPAL)).toBeNull();
    expect(permissionNote(ADMIN, { ...OTHER_ADMIN, id: 'u1' })).toBeNull();
    expect(permissionNote(DETAIL, OTHER_ADMIN)).toContain('dar el perfil de administrador');
    expect(permissionNote(ADMIN, OTHER_ADMIN)).toContain('de otro administrador');
    expect(permissionNote({ ...ADMIN, isPrincipalAdmin: true }, OTHER_ADMIN)).toContain(
      'Es el administrador principal',
    );
  });
});

describe('profileMessage and profileToast', () => {
  beforeEach(() => initAppTranslations());

  function rowOf(detail: AdminUserDetail, profile: string) {
    const row = profileRows(detail, PRINCIPAL).find((candidate) => candidate.profile === profile);
    if (!row) {
      throw new Error(`No row for ${profile}`);
    }
    return row;
  }

  it('explains granting a driver profile still needs the declaration and a vehicle', () => {
    const none = { ...DETAIL, profiles: [] };

    expect(profileMessage(rowOf(none, 'driver'), 'Lucía')).toContain('declaración del conductor');
    expect(profileMessage(rowOf(none, 'passenger'), 'Lucía')).toContain('pedir plaza');
    expect(profileToast(rowOf(none, 'driver'))).toBe('Perfil de conductor concedido.');
  });

  it('describes enabling, disabling, granting and revoking', () => {
    const admin = {
      ...DETAIL,
      profiles: [...DETAIL.profiles, { profile: 'admin' as const, isActive: true }],
    };

    expect(profileMessage(rowOf(DETAIL, 'driver'), 'Lucía')).toContain('se cerrarán sus sesiones');
    expect(profileMessage(rowOf(DETAIL, 'passenger'), 'Lucía')).toContain('volver a usar');
    expect(profileMessage(rowOf(DETAIL, 'admin'), 'Lucía')).toContain('podrá entrar en el panel');
    expect(profileMessage(rowOf(admin, 'admin'), 'Lucía')).toContain('dejará de tener acceso');
    expect(profileToast(rowOf(DETAIL, 'driver'))).toBe('Perfil de conductor inhabilitado.');
    expect(profileToast(rowOf(DETAIL, 'passenger'))).toBe('Perfil de pasajero habilitado.');
    expect(profileToast(rowOf(admin, 'admin'))).toBe('Perfil de administrador revocado.');
    expect(
      profileToast(
        rowOf({ ...DETAIL, profiles: [{ profile: 'admin', isActive: false }] }, 'admin'),
      ),
    ).toBe('Perfil de administrador concedido.');
  });
});
