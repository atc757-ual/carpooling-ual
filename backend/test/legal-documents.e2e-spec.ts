import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { registerUser } from './support/accounts';
import { deleteTestUsers } from './support/cleanup';
import { withLegalVersionsLock } from './support/legal-versions-lock';

// Documentos legales con versiones: la vigente sin sesión, el borrador y su
// publicación desde el panel, y la aceptación de la versión nueva. Los
// usuarios llevan el prefijo EMAIL_PREFIX. Las versiones que crea el test (y
// sus eventos) se borran al terminar: quedan las 1.0 y los borradores que
// traen las migraciones, tal como estaban
const EMAIL_PREFIX = 'legal-documents-e2e-';
const PASSWORD = 'secret-password';

interface Document {
  type: string;
  version: string;
  content: string;
  status?: string;
}

interface DraftRow {
  id: string;
  type: string;
  version: string;
  content: string;
  change_type: string;
  summary: string | null;
  content_en: string | null;
  summary_en: string | null;
  created_at: Date;
}

describe('Legal documents (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let adminToken: string;
  let userToken: string;
  let originalDrafts: DraftRow[] = [];
  // Las versiones publicadas que trae la base de datos (la 1.0 de cada tipo y
  // las que publican las migraciones, como la política 1.1): no se borran
  let originalPublishedIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
    // Los borradores que trae la base de datos (p. ej. el de la política que
    // añade una migración): los tests los cambian y se dejan como estaban
    originalDrafts = await dataSource.query<DraftRow[]>(
      `SELECT id, type, version, content, change_type, summary, content_en,
              summary_en, created_at
         FROM legal_documents WHERE status = 'draft'`,
    );
    const published = await dataSource.query<{ id: string }[]>(
      "SELECT id FROM legal_documents WHERE status = 'published'",
    );
    originalPublishedIds = published.map(({ id }) => id);
  });

  beforeEach(async () => {
    adminToken = await login('admin', true);
    userToken = await login('pia', false);
  });

  afterEach(async () => {
    await removeTestVersions();
    await deleteTestUsers(dataSource, EMAIL_PREFIX);
  });

  afterAll(async () => {
    await app.close();
  });

  // Las versiones que crean los tests, con las aceptaciones que apuntan a
  // ellas (de los usuarios de prueba); los borradores que había se vuelven a
  // dejar como estaban (un test puede haberlos cambiado o publicado)
  async function removeTestVersions(): Promise<void> {
    await deleteTestVersions();
    await Promise.all(
      originalDrafts.map((draft) =>
        dataSource.query(
          `INSERT INTO legal_documents
             (id, type, version, content, status, change_type, summary,
              content_en, summary_en, created_at)
           VALUES ($1, $2, $3, $4, 'draft', $5, $6, $7, $8, $9)`,
          [
            draft.id,
            draft.type,
            draft.version,
            draft.content,
            draft.change_type,
            draft.summary,
            draft.content_en,
            draft.summary_en,
            draft.created_at,
          ],
        ),
      ),
    );
  }

  // Todo lo que no estaba publicado al empezar (las versiones de los tests y
  // los borradores, que se vuelven a crear después)
  async function deleteTestVersions(): Promise<void> {
    const testVersions = `SELECT id FROM legal_documents
        WHERE id <> ALL($1::uuid[])`;
    await dataSource.query(
      `DELETE FROM events WHERE source_entity_id IN (${testVersions})`,
      [originalPublishedIds],
    );
    await dataSource.query(
      `DELETE FROM user_consents WHERE document_id IN (${testVersions})`,
      [originalPublishedIds],
    );
    await dataSource.query(
      'DELETE FROM legal_documents WHERE id <> ALL($1::uuid[])',
      [originalPublishedIds],
    );
  }

  async function login(name: string, isAdmin: boolean): Promise<string> {
    const email = `${EMAIL_PREFIX}${name}@ual.es`;
    const id = await registerUser(app, {
      name,
      email,
      password: PASSWORD,
      profiles: ['passenger'],
    });
    if (isAdmin) {
      await dataSource.query(
        'INSERT INTO admin_profiles (user_id) VALUES ($1)',
        [id],
      );
    }
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    return (response.body as { accessToken: string }).accessToken;
  }

  function admin(
    method: 'get' | 'put' | 'post',
    path: string,
    token = adminToken,
  ): request.Test {
    return request(app.getHttpServer())
      [method](`/api/admin/legal-documents${path}`)
      .set('Authorization', `Bearer ${token}`);
  }

  function pending(): request.Test {
    return request(app.getHttpServer())
      .get('/api/users/me/legal-documents/pending')
      .set('Authorization', `Bearer ${userToken}`);
  }

  function accept(version: string): request.Test {
    return request(app.getHttpServer())
      .post('/api/users/me/legal-acceptances')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ type: 'terms', version });
  }

  it('serves the current version without a session', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/legal-documents/privacy')
      .expect(200);

    expect(response.body).toMatchObject({
      '@type': 'LegalDocument',
      type: 'privacy',
      version: '1.6',
    });
    expect((response.body as Document).content).toContain('<h2>');
    await request(app.getHttpServer())
      .get('/api/legal-documents/cookies')
      .expect(400);

    // En inglés, la traducción de su migración; un idioma que no hay, 400
    const english = await request(app.getHttpServer())
      .get('/api/legal-documents/privacy?lang=en')
      .expect(200);
    expect(english.body).toMatchObject({ version: '1.6', lang: 'en' });
    expect((english.body as Document).content).toContain(
      '<h2>In a nutshell</h2>',
    );
    await request(app.getHttpServer())
      .get('/api/legal-documents/privacy?lang=fr')
      .expect(400);
  });

  // Mientras una versión de prueba está publicada, nadie se registra (el
  // candado lo toman los registros de los demás tests: legal-versions-lock.ts).
  // Los usuarios de este test ya se registraron en beforeEach
  it('publishes a sanitized major change that users must accept', () =>
    withLegalVersionsLock(dataSource, 'exclusive', async () => {
      expect((await pending().expect(200)).body).toEqual([]);

      const draft = await admin('put', '/terms/draft')
        .send({
          content:
            '<h2 onclick="x()">1. Nuevo</h2><p>Texto<script>alert(1)</script></p><a href="javascript:x">y</a>',
          changeType: 'major',
        })
        .expect(200);
      expect(draft.body).toMatchObject({
        version: '2.0',
        status: 'draft',
        changeType: 'major',
        summary: null,
        content: '<h2>1. Nuevo</h2><p>Texto</p><a>y</a>',
      });
      // El borrador no cambia la vigente y no se publica sin «Qué ha cambiado»
      await request(app.getHttpServer())
        .get('/api/legal-documents/terms')
        .expect(200)
        .expect(({ body }) => expect((body as Document).version).toBe('1.1'));
      const noSummary = await admin('post', '/terms/draft/publish').expect(422);
      expect((noSummary.body as { code: string }).code).toBe(
        'LEGAL_SUMMARY_REQUIRED',
      );

      await admin('put', '/terms/draft')
        .send({
          content: '<h2>1. Nuevo</h2><p>Texto</p>',
          changeType: 'major',
          summary: '  Nuevas normas de convivencia.  ',
        })
        .expect(200);
      // Ni sin la traducción al inglés
      const noEnglish = await admin('post', '/terms/draft/publish').expect(422);
      expect((noEnglish.body as { code: string }).code).toBe(
        'LEGAL_TRANSLATION_REQUIRED',
      );
      const translated = await admin('put', '/terms/draft')
        .send({
          content: '<h2>1. Nuevo</h2><p>Texto</p>',
          changeType: 'major',
          summary: '  Nuevas normas de convivencia.  ',
          contentEn: '<h2 onclick="x()">1. New</h2><p>Text</p>',
          summaryEn: '  New rules.  ',
        })
        .expect(200);
      expect(translated.body).toMatchObject({
        contentEn: '<h2>1. New</h2><p>Text</p>',
        summaryEn: 'New rules.',
      });
      await admin('post', '/terms/draft/publish').expect(200);
      try {
        expect((await pending().expect(200)).body).toEqual([
          {
            type: 'terms',
            version: '2.0',
            href: '/api/legal-documents/terms',
          },
        ]);
        // Un cambio importante se pide aceptar al entrar: no va a Avisos
        const notices = await request(app.getHttpServer())
          .get('/api/users/me/notifications')
          .set('Authorization', `Bearer ${userToken}`)
          .expect(200);
        expect(notices.body).toEqual([]);
        const outdated = await accept('1.0').expect(409);
        expect((outdated.body as { code: string }).code).toBe(
          'LEGAL_DOCUMENT_OUTDATED',
        );
        await accept('2.0').expect(204);
        await accept('2.0').expect(204);
        expect((await pending().expect(200)).body).toEqual([]);

        // La aceptación apunta a la versión exacta y guarda el hash de su texto
        const [consent] = await dataSource.query<
          { content_hash: string; version: string; hash: string }[]
        >(
          `SELECT c.document_id, c.content_hash, d.version,
                encode(sha256(convert_to(d.content, 'UTF8')), 'hex') AS hash
           FROM user_consents c JOIN legal_documents d ON d.id = c.document_id
          WHERE c.source = 'document_update' AND c.user_id = (
            SELECT id FROM users WHERE email = $1)`,
          [`${EMAIL_PREFIX}pia@ual.es`],
        );
        expect(consent).toMatchObject({
          version: '2.0',
          content_hash: consent.hash,
        });

        const current = await request(app.getHttpServer())
          .get('/api/legal-documents/terms')
          .expect(200);
        expect(current.body).toMatchObject({
          version: '2.0',
          lang: 'es',
          changeType: 'major',
          summary: 'Nuevas normas de convivencia.',
        });
        const english = await request(app.getHttpServer())
          .get('/api/legal-documents/terms?lang=en')
          .expect(200);
        expect(english.body).toMatchObject({
          version: '2.0',
          lang: 'en',
          content: '<h2>1. New</h2><p>Text</p>',
          summary: 'New rules.',
        });
      } finally {
        // Antes de soltar el candado (legal-versions-lock.ts)
        await removeTestVersions();
      }
    }));

  it('asks nothing after a minor change and never edits a published version', () =>
    withLegalVersionsLock(dataSource, 'exclusive', async () => {
      const draft = await admin('put', '/privacy/draft')
        .send({ content: '<p>Aclaración</p>', summary: 'Una aclaración.' })
        .expect(200);
      expect(draft.body).toMatchObject({ version: '1.7', changeType: 'minor' });
      // Cambiar el tipo cambia el número del borrador
      await admin('put', '/privacy/draft')
        .send({
          content: '<p>Aclaración</p>',
          summary: 'x',
          changeType: 'major',
        })
        .expect(200)
        .expect(({ body }) => expect((body as Document).version).toBe('2.0'));
      await admin('put', '/privacy/draft')
        .send({
          content: '<p>Aclaración</p>',
          summary: 'Una aclaración.',
          contentEn: '<p>Clarification</p>',
          summaryEn: 'A clarification.',
        })
        .expect(200);

      const published = await admin('post', '/privacy/draft/publish').expect(
        200,
      );
      const documentId = (published.body as { id: string }).id;
      // El cambio menor avisa a todos los usuarios activos, también a los que
      // crean a la vez otros tests (en paralelo) y que cuentan sus avisos: se
      // borran al momento todos los avisos de esta versión salvo los de este test
      await dataSource.query(
        `DELETE FROM notifications
        WHERE legal_document_id = $1
          AND user_id NOT IN (SELECT id FROM users WHERE email LIKE $2)`,
        [documentId, `${EMAIL_PREFIX}%`],
      );
      try {
        expect((await pending().expect(200)).body).toEqual([]);

        // Solo se avisa, en Avisos, con el enlace al documento y sin viaje
        const notices = await request(app.getHttpServer())
          .get('/api/users/me/notifications')
          .set('Authorization', `Bearer ${userToken}`)
          .expect(200);
        expect(notices.body).toEqual([
          expect.objectContaining({
            type: 'privacy_updated',
            trip: null,
            request: null,
            // Con su número: dos avisos seguidos se distinguen
            legalDocument: {
              id: (published.body as { id: string }).id,
              href: '/api/legal-documents/privacy',
              version: (published.body as Document).version,
            },
            isRead: false,
          }),
        ]);

        await expect(
          dataSource.query(
            "UPDATE legal_documents SET content = '<p>Otro</p>' WHERE id = $1",
            [(published.body as { id: string }).id],
          ),
        ).rejects.toThrow('A published legal document cannot be changed');
        // Tampoco su traducción, una vez escrita
        await expect(
          dataSource.query(
            "UPDATE legal_documents SET content_en = '<p>Other</p>' WHERE id = $1",
            [(published.body as { id: string }).id],
          ),
        ).rejects.toThrow('A published legal document cannot be changed');
      } finally {
        await removeTestVersions();
      }
    }));

  // Los textos definitivos (20/12/2026), publicados por su migración: sin el
  // «Texto provisional» y con un solo nombre para la app
  it('publishes the final legal texts: not provisional, one app name', () =>
    withLegalVersionsLock(dataSource, 'shared', async () => {
      const current = await dataSource.query<
        { type: string; version: string; content: string; content_en: string }[]
      >(
        `SELECT DISTINCT ON (type) type, version, content, content_en
           FROM legal_documents WHERE status = 'published'
          ORDER BY type, published_at DESC`,
      );
      const versions = Object.fromEntries(
        current.map(({ type, version }) => [type, version]),
      );

      expect(versions).toMatchObject({
        terms: '1.1',
        privacy: '1.6',
        driver_declaration: '1.2',
        vehicle_declaration: '1.1',
      });
      for (const { content, content_en } of current) {
        expect(content).not.toContain('Texto provisional');
        expect(content_en).not.toContain('Provisional text');
        expect(`${content}${content_en}`).not.toContain('UAL Carpool');
      }
      const privacy = current.find(({ type }) => type === 'privacy');
      expect(privacy?.content).toContain(
        'pasajero con plaza ve solo su trayecto',
      );
      expect(privacy?.content_en).toContain('sees only their own leg');
      const terms = current.find(({ type }) => type === 'terms');
      expect(terms?.content).toContain('<h2>1. Qué es Carpooling UAL</h2>');
      expect(terms?.content_en).toContain('<h2>1. What Carpooling UAL is</h2>');
    }));

  it('lists every version and fails without a draft to publish', async () => {
    const list = await admin('get', '?type=privacy').expect(200);
    expect((list.body as Document[]).map(({ version }) => version)).toContain(
      '1.0',
    );
    // Sin borrador (el de la política 1.1 lo publicó su migración)
    const missing = await admin('post', '/terms/draft/publish').expect(404);
    expect((missing.body as { code: string }).code).toBe(
      'LEGAL_DRAFT_NOT_FOUND',
    );
    await admin('get', '/terms/draft').expect(404);
  });

  // También las que ya no están vigentes: la 1.0 la tradujo su migración
  it('has every published version of the privacy policy in English', async () => {
    const untranslated = await dataSource.query<{ version: string }[]>(
      `SELECT version FROM legal_documents
        WHERE type = 'privacy' AND status = 'published' AND content_en IS NULL`,
    );
    expect(untranslated).toEqual([]);
  });

  it('publishes the privacy policies 1.1 to 1.6 with their migrations, as minor changes', async () => {
    const current = await request(app.getHttpServer())
      .get('/api/legal-documents/privacy')
      .expect(200);
    expect(current.body).toMatchObject({
      version: '1.6',
      changeType: 'minor',
    });
    const { content } = current.body as { content: string };
    // Lo que ya traía la 1.5: la entrada con huella, antes de «Quién los ve»
    const [privacy15] = await dataSource.query<{ summary: string }[]>(
      `SELECT summary FROM legal_documents
        WHERE type = 'privacy' AND version = '1.5'`,
    );
    expect(privacy15.summary).toContain('tu huella nunca sale de tu móvil');
    expect(content).toContain('<h2>Entrar con huella (app Android)</h2>');
    expect(content.indexOf('Entrar con huella')).toBeLessThan(
      content.indexOf('<h2>Quién los ve</h2>'),
    );
    // Lo que ya traía la 1.4: el acceso y la portabilidad
    expect(content).toContain('Puedes descargarlos, corregirlos o suprimirlos');
    expect(content).toContain(
      'fichero JSON con «Descargar mis datos» (acceso y\n  portabilidad)',
    );
    expect(content).not.toContain('Puedes pedir verlos');
    const english = await request(app.getHttpServer())
      .get('/api/legal-documents/privacy?lang=en')
      .expect(200);
    expect((english.body as Document).content).toContain(
      'JSON file with "Download my data"',
    );
    expect((english.body as Document).content).toContain(
      '<h2>Fingerprint sign-in (Android app)</h2>',
    );
    // Lo que ya traía la 1.3: el recorrido se borra como mucho 48 horas después
    expect(content).toContain('como mucho 48 horas después');
    expect(content).not.toContain('el recorrido se borra entonces');
    // Lo que ya traía la 1.2: los correos del viaje y el chat directo
    expect(content).toContain('<h2>Correos del viaje</h2>');
    expect(content).toContain('un chat de los dos');
    expect(content).toContain('el pasajero de esa conversación');
    expect(content).not.toContain('saber si todos han leído');
    // Lo que ya traía la 1.1
    expect(content).toContain('Ubicación del conductor durante el viaje');
    expect(content).toContain('artículo 6.1.b');
    expect(content).toContain('Compartir el viaje en directo');
    // Las seis, registradas como si se publicaran desde el panel
    const events = await dataSource.query<{ payload: { version: string } }[]>(
      `SELECT e.payload FROM events e
         JOIN legal_documents d ON d.id = e.source_entity_id
        WHERE e.type = 'legal_document.published' AND d.type = 'privacy'
          AND d.version IN ('1.1', '1.2', '1.3', '1.4', '1.5', '1.6')
        ORDER BY d.version`,
    );
    expect(events.map(({ payload }) => payload)).toEqual([
      expect.objectContaining({ version: '1.1', adminId: null }),
      expect.objectContaining({ version: '1.2', adminId: null }),
      expect.objectContaining({ version: '1.3', adminId: null }),
      expect.objectContaining({ version: '1.4', adminId: null }),
      expect.objectContaining({ version: '1.5', adminId: null }),
      expect.objectContaining({ version: '1.6', adminId: null }),
    ]);
  });

  it('lets only admins manage the documents', async () => {
    const list = await admin('get', '', userToken).expect(403);
    expect((list.body as { code: string }).code).toBe('PROFILE_REQUIRED');
    await admin('put', '/terms/draft', userToken)
      .send({ content: '<p>Nada</p>' })
      .expect(403);
  });
});
