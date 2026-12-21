import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { TotpAccountService } from '../src/modules/auth/totp/totp-account.service';
import { codeOfStep, stepAt } from '../src/modules/auth/totp/totp-code';
import {
  forgetFailedLogins,
  lastCodeSentTo,
  registerUser,
  resetOtpSendLimitsForTests,
  testMailbox,
} from './support/accounts';
import { deleteTestUsers } from './support/cleanup';
import {
  getPrincipalAdminId,
  getPrincipalAdminToken,
} from './support/principal-admin';

// Doble factor de los administradores de punta a punta, con
// ADMIN_TOTP_REQUIRED=true (los demás tests lo apagan). Los usuarios llevan
// el prefijo EMAIL_PREFIX y se borran después de cada test
const EMAIL_PREFIX = 'totp-e2e-';
const ADMIN = `${EMAIL_PREFIX}admin@ual.es`;
const DRIVER = `${EMAIL_PREFIX}driver@ual.es`;
const PASSWORD = 'secret-password';
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

interface Session {
  accessToken: string;
  refreshToken: string;
  isTotpSetupRequired: boolean;
  user: { profiles: string[] };
}

interface Enrolled {
  secret: Buffer;
  recoveryCodes: string[];
  session: Session;
}

// Lo que hace la app autenticadora con la clave del QR
function fromBase32(text: string): Buffer {
  const bits = [...text]
    .map((char) => BASE32.indexOf(char).toString(2).padStart(5, '0'))
    .join('');
  const bytes = bits.match(/.{8}/g) ?? [];
  return Buffer.from(bytes.map((byte) => Number.parseInt(byte, 2)));
}

describe('Two-factor authentication API (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let adminId: string;
  const originalRequired = process.env.ADMIN_TOTP_REQUIRED;

  beforeAll(async () => {
    process.env.ADMIN_TOTP_REQUIRED = 'true';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    adminId = await registerUser(app, {
      name: 'Ana',
      email: ADMIN,
      password: PASSWORD,
      profiles: ['passenger'],
    });
    await dataSource.query('INSERT INTO admin_profiles (user_id) VALUES ($1)', [
      adminId,
    ]);
  });

  afterEach(async () => {
    await forgetFailedLogins(app, [ADMIN, DRIVER]);
    await resetOtpSendLimitsForTests(app, [ADMIN, DRIVER]);
    await deleteTestUsers(dataSource, EMAIL_PREFIX);
  });

  afterAll(async () => {
    await app.close();
    if (originalRequired === undefined) {
      delete process.env.ADMIN_TOTP_REQUIRED;
    } else {
      process.env.ADMIN_TOTP_REQUIRED = originalRequired;
    }
  });

  function post(path: string, body: object, token?: string): request.Test {
    const call = request(app.getHttpServer()).post(`/api/${path}`);
    if (token !== undefined) {
      void call.set('Authorization', `Bearer ${token}`);
    }
    return call.send(body);
  }

  function get(path: string, token: string): request.Test {
    return request(app.getHttpServer())
      .get(`/api/${path}`)
      .set('Authorization', `Bearer ${token}`);
  }

  async function login(email = ADMIN): Promise<Session> {
    const response = await post('auth/login', {
      email,
      password: PASSWORD,
    }).expect(200);
    return response.body as Session;
  }

  async function challenge(): Promise<string> {
    const response = await post('auth/login', {
      email: ADMIN,
      password: PASSWORD,
    }).expect(200);
    expect(response.body).toMatchObject({ '@type': 'TotpChallenge' });
    expect(response.body).not.toHaveProperty('accessToken');
    return (response.body as { challengeToken: string }).challengeToken;
  }

  // Código de la app: el del paso actual o uno de los de al lado
  function codeAt(secret: Buffer, drift = 0): string {
    return codeOfStep(secret, stepAt(new Date()) + drift);
  }

  // Pide el código del correo y empieza con él: devuelve la clave del QR
  async function startSetup(session: Session): Promise<Buffer> {
    await allowAnotherCode();
    await post('users/me/totp/email-code', {}, session.accessToken).expect(202);
    const started = await post(
      'users/me/totp',
      { emailCode: lastCodeSentTo(app, ADMIN) },
      session.accessToken,
    ).expect(200);
    return fromBase32((started.body as { secret: string }).secret);
  }

  // Como si ya hubiera pasado el minuto entre dos envíos
  function allowAnotherCode(): Promise<unknown> {
    return dataSource.query('DELETE FROM email_codes WHERE user_id = $1', [
      adminId,
    ]);
  }

  async function reset(
    token: string,
    userId = adminId,
    reason = 'Lost the phone and the codes',
  ): Promise<request.Response> {
    return post(`users/${userId}/totp/reset`, { reason }, token);
  }

  // Lo activa con el código del paso anterior, para poder usar el actual
  async function enable(): Promise<Enrolled> {
    const session = await login();
    const secret = await startSetup(session);
    const confirmed = await post(
      'users/me/totp/confirm',
      { code: codeAt(secret, -1), refreshToken: session.refreshToken },
      session.accessToken,
    ).expect(200);
    const { recoveryCodes } = confirmed.body as { recoveryCodes: string[] };
    return { secret, recoveryCodes, session };
  }

  describe('who it is for', () => {
    it.each([[['passenger']], [['driver', 'passenger']]])(
      'does not affect an account with the profiles %j',
      async (profiles) => {
        await registerUser(app, {
          name: 'Luis',
          email: DRIVER,
          password: PASSWORD,
          profiles,
        });

        const session = await login(DRIVER);

        expect(session.isTotpSetupRequired).toBe(false);
        expect(session.accessToken).toBeDefined();
        const { accessToken, refreshToken } = session;
        const rejected = [
          await get('users/me/totp', accessToken),
          await post(
            'users/me/totp/email-code',
            { password: PASSWORD },
            accessToken,
          ),
          await post('users/me/totp', { emailCode: '123456' }, accessToken),
          await post(
            'users/me/totp/confirm',
            { code: '123456', refreshToken },
            accessToken,
          ),
          await post('users/me/totp/disable', { code: '123456' }, accessToken),
        ];
        rejected.forEach((response) => {
          expect(response.status).toBe(403);
          expect(response.body).toMatchObject({ code: 'PROFILE_REQUIRED' });
        });
      },
    );

    it('stops asking for the code when the admin profile is removed', async () => {
      await enable();
      // El administrador principal le quita el perfil, por la API
      const principalToken = await getPrincipalAdminToken(app);
      await request(app.getHttpServer())
        .put(`/api/users/${adminId}/profiles/admin`)
        .set('Authorization', `Bearer ${principalToken}`)
        .send({ isActive: false, reason: 'No longer an administrator' })
        .expect(200);

      const session = await login();
      expect(session.accessToken).toBeDefined();
      expect(session.isTotpSetupRequired).toBe(false);
    });
  });

  describe('setting it up', () => {
    it('keeps an administrator out of the panel until it is enabled', async () => {
      const session = await login();
      expect(session.isTotpSetupRequired).toBe(true);
      expect(session.user.profiles).toContain('admin');
      await get('admin/users', session.accessToken).expect(403);

      const secret = await startSetup(session);
      await post(
        'users/me/totp/confirm',
        { code: codeAt(secret), refreshToken: session.refreshToken },
        session.accessToken,
      ).expect(200);

      // El token ya emitido sigue sin el perfil; al renovar, lo lleva
      const renewed = await post('auth/refresh', {
        refreshToken: session.refreshToken,
      }).expect(200);
      const body = renewed.body as Session;
      expect(body.isTotpSetupRequired).toBe(false);
      await get('admin/users', body.accessToken).expect(200);
    });

    it('asks for the password with a renewed session', async () => {
      const session = await login();
      const renewed = await post('auth/refresh', {
        refreshToken: session.refreshToken,
      }).expect(200);
      const { accessToken } = renewed.body as Session;

      const missing = await post('users/me/totp/email-code', {}, accessToken);
      const wrong = await post(
        'users/me/totp/email-code',
        { password: 'wrong-password' },
        accessToken,
      );
      const right = await post(
        'users/me/totp/email-code',
        { password: PASSWORD },
        accessToken,
      );

      expect(missing.status).toBe(403);
      expect(missing.body).toMatchObject({
        code: 'PASSWORD_CONFIRMATION_REQUIRED',
      });
      expect(wrong.status).toBe(401);
      expect(right.status).toBe(202);
    });

    it('gives the key only with the code of the email, and only once', async () => {
      const { accessToken } = await login();
      const unasked = await post(
        'users/me/totp',
        { emailCode: '123456' },
        accessToken,
      );
      await post('users/me/totp/email-code', {}, accessToken).expect(202);
      const emailCode = lastCodeSentTo(app, ADMIN);
      const wrongCode = emailCode === '000000' ? '000001' : '000000';

      const wrong = await post(
        'users/me/totp',
        { emailCode: wrongCode },
        accessToken,
      );
      const right = await post('users/me/totp', { emailCode }, accessToken);
      const repeated = await post('users/me/totp', { emailCode }, accessToken);

      for (const response of [unasked, wrong, repeated]) {
        expect(response.status).toBe(400);
        expect(response.body).toMatchObject({
          code: 'INVALID_VERIFICATION_CODE',
        });
      }
      expect(right.status).toBe(200);
    });

    it('stores neither the secret nor the recovery codes as they are', async () => {
      const { secret, recoveryCodes } = await enable();

      const [row] = await dataSource.query<{ secret_encrypted: string }[]>(
        'SELECT secret_encrypted FROM user_totp WHERE user_id = $1',
        [adminId],
      );
      const codes = await dataSource.query<{ code_hash: string }[]>(
        'SELECT code_hash FROM totp_recovery_codes WHERE user_id = $1',
        [adminId],
      );
      const stored = Buffer.from(row.secret_encrypted, 'base64');
      expect(stored.includes(secret)).toBe(false);
      expect(codes).toHaveLength(8);
      codes.forEach(({ code_hash }) => {
        expect(recoveryCodes).not.toContain(code_hash);
      });
    });

    it('closes the other sessions and cannot be started again', async () => {
      const other = await login();
      const { session } = await enable();

      await post('auth/refresh', { refreshToken: other.refreshToken }).expect(
        401,
      );
      const again = await post(
        'users/me/totp/email-code',
        { password: PASSWORD },
        session.accessToken,
      );
      expect(again.status).toBe(409);
      expect(again.body).toMatchObject({ code: 'TOTP_ALREADY_ENABLED' });
    });
  });

  describe('login', () => {
    it('opens the session with the code of the app, only once', async () => {
      const { secret } = await enable();
      const code = codeAt(secret);

      const response = await post('auth/login/totp', {
        challengeToken: await challenge(),
        code,
      }).expect(200);
      expect((response.body as Session).accessToken).toBeDefined();

      const repeated = await post('auth/login/totp', {
        challengeToken: await challenge(),
        code,
      });
      expect(repeated.status).toBe(400);
      expect(repeated.body).toMatchObject({ code: 'INVALID_TOTP_CODE' });
    });

    it('opens the session with a recovery code, only once', async () => {
      const { recoveryCodes } = await enable();
      const [recoveryCode] = recoveryCodes;

      const response = await post('auth/login/totp', {
        challengeToken: await challenge(),
        recoveryCode: recoveryCode.toLowerCase(),
      }).expect(200);
      const status = await get(
        'users/me/totp',
        (response.body as Session).accessToken,
      ).expect(200);
      expect(status.body).toMatchObject({
        isEnabled: true,
        recoveryCodesLeft: 7,
      });

      await post('auth/login/totp', {
        challengeToken: await challenge(),
        recoveryCode,
      }).expect(400);
    });

    it('does not accept the challenge as a session', async () => {
      await enable();

      await get('users/me', await challenge()).expect(401);
    });

    it('locks the account after 5 wrong codes', async () => {
      const { recoveryCodes } = await enable();
      const challengeToken = await challenge();
      for (let attempt = 0; attempt < 5; attempt++) {
        await post('auth/login/totp', {
          challengeToken,
          recoveryCode: 'AAAAA-AAAAA',
        }).expect(400);
      }

      const locked = await post('auth/login/totp', {
        challengeToken,
        recoveryCode: recoveryCodes[0],
      });
      expect(locked.status).toBe(429);
      expect(locked.body).toMatchObject({ code: 'TOO_MANY_LOGIN_ATTEMPTS' });
    });
  });

  it('is disabled with a code, and has to be set up again', async () => {
    const { session, recoveryCodes } = await enable();

    await post(
      'users/me/totp/disable',
      { recoveryCode: recoveryCodes[0] },
      session.accessToken,
    ).expect(204);

    const next = await login();
    expect(next.isTotpSetupRequired).toBe(true);
    const events = await dataSource.query<{ type: string; payload: object }[]>(
      `SELECT type, payload FROM events
        WHERE source_entity_id = $1 AND type LIKE 'user.totp%'
        ORDER BY sequence`,
      [adminId],
    );
    expect(events).toEqual([
      { type: 'user.totp_enabled', payload: {} },
      { type: 'user.totp_disabled', payload: {} },
    ]);
  });

  describe('reset by the principal administrator', () => {
    it('removes it, closes the sessions and asks to set it up again', async () => {
      const { session, recoveryCodes } = await enable();
      const challengeToken = await challenge();
      const principalToken = await getPrincipalAdminToken(app);
      const detail = () => get(`admin/users/${adminId}`, principalToken);
      expect((await detail()).body).toMatchObject({ isTotpEnabled: true });

      expect((await reset(principalToken)).status).toBe(204);

      expect((await detail()).body).toMatchObject({
        isTotpEnabled: false,
        profiles: expect.arrayContaining([
          { profile: 'admin', isActive: true },
        ]) as unknown,
      });
      await post('auth/refresh', { refreshToken: session.refreshToken }).expect(
        401,
      );
      // Ni lo que estaba a medias ni los códigos antiguos sirven ya
      const stale = await post('auth/login/totp', {
        challengeToken,
        recoveryCode: recoveryCodes[0],
      });
      expect(stale.status).toBeGreaterThanOrEqual(400);
      expect(testMailbox(app).lastSentTo(ADMIN)?.subject).toBe(
        'Se ha restablecido tu doble factor de Carpooling UAL',
      );
      const actions = await dataSource.query<object[]>(
        `SELECT admin_id, action, reason FROM admin_actions
          WHERE target_user_id = $1 AND action = 'totp.reset'`,
        [adminId],
      );
      expect(actions).toEqual([
        {
          admin_id: await getPrincipalAdminId(dataSource),
          action: 'totp.reset',
          reason: 'Lost the phone and the codes',
        },
      ]);

      const next = await login();
      expect(next.isTotpSetupRequired).toBe(true);
      await get('admin/users', next.accessToken).expect(403);
      await startSetup(next);
    });

    it('is rejected for the other administrators, for oneself and without it', async () => {
      const { session } = await enable();
      const renewed = await post('auth/refresh', {
        refreshToken: session.refreshToken,
      }).expect(200);
      const principalToken = await getPrincipalAdminToken(app);
      const principalId = await getPrincipalAdminId(dataSource);

      const byOther = await reset(
        (renewed.body as Session).accessToken,
        principalId,
      );
      const own = await reset(principalToken, principalId);
      const shortReason = await reset(principalToken, adminId, 'Phone');
      await reset(principalToken);
      const twice = await reset(principalToken);

      expect(byOther.status).toBe(403);
      expect(byOther.body).toMatchObject({ code: 'PRINCIPAL_ADMIN_REQUIRED' });
      expect(own.status).toBe(409);
      expect(own.body).toMatchObject({ code: 'CANNOT_RESET_OWN_TOTP' });
      expect(shortReason.status).toBe(400);
      expect(twice.status).toBe(409);
      expect(twice.body).toMatchObject({ code: 'TOTP_NOT_ENABLED' });
    });
  });

  it('is reset by email from the server', async () => {
    await enable();

    const service = app.get(TotpAccountService);
    await expect(service.resetByEmail(ADMIN)).resolves.toBe(true);

    expect((await login()).isTotpSetupRequired).toBe(true);
  });
});
