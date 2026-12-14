import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { setupApiDocs } from '../src/shared/http/openapi';

const COMMITTED_OPENAPI = join(
  __dirname,
  '..',
  '..',
  'docs',
  'api',
  'openapi.json',
);

// Documentación OpenAPI: Swagger UI se sirve y el fichero del repositorio
// (docs/api/openapi.json) coincide con el código
describe('API docs (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    setupApiDocs(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves Swagger UI at /api/docs', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/docs')
      .expect(200);

    expect(response.text).toContain('swagger-ui');
  });

  it('documents every endpoint in the OpenAPI document', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/docs/openapi.json')
      .expect(200);

    const { paths } = response.body as { paths: Record<string, object> };
    expect(Object.keys(paths).sort()).toEqual([
      '/api/admin/calibration',
      '/api/admin/catalogs/avatars',
      '/api/admin/catalogs/avatars/{key}',
      '/api/admin/catalogs/avatars/{key}/image',
      '/api/admin/catalogs/avatars/{key}/move',
      '/api/admin/catalogs/campus-parkings',
      '/api/admin/catalogs/campus-parkings/{id}',
      '/api/admin/catalogs/campus-parkings/{id}/move',
      '/api/admin/catalogs/travel-preferences',
      '/api/admin/catalogs/travel-preferences/{key}',
      '/api/admin/catalogs/travel-preferences/{key}/move',
      '/api/admin/catalogs/vehicle-brands',
      '/api/admin/catalogs/vehicle-brands/{key}',
      '/api/admin/catalogs/vehicle-brands/{key}/move',
      '/api/admin/catalogs/vehicle-colors',
      '/api/admin/catalogs/vehicle-colors/{key}',
      '/api/admin/catalogs/vehicle-colors/{key}/move',
      '/api/admin/daily-simulation/days',
      '/api/admin/daily-simulation/days/{date}',
      '/api/admin/daily-simulation/days/{date}/trips',
      '/api/admin/digital-twin',
      '/api/admin/digital-twin/trips/{id}',
      '/api/admin/events',
      '/api/admin/events/{id}',
      '/api/admin/faq-topics',
      '/api/admin/faq-topics/{key}',
      '/api/admin/faq-topics/{key}/move',
      '/api/admin/faqs',
      '/api/admin/faqs/{id}',
      '/api/admin/faqs/{id}/move',
      '/api/admin/faqs/{id}/publish',
      '/api/admin/faqs/{id}/unpublish',
      '/api/admin/legal-documents',
      '/api/admin/legal-documents/{type}/draft',
      '/api/admin/legal-documents/{type}/draft/publish',
      '/api/admin/overview',
      '/api/admin/settings',
      '/api/admin/simulation-sweeps',
      '/api/admin/simulation-sweeps/{id}',
      '/api/admin/simulations',
      '/api/admin/simulations/scenarios',
      '/api/admin/simulations/{id}',
      '/api/admin/simulations/{id}/cancel',
      '/api/admin/simulations/{id}/results',
      '/api/admin/simulations/{id}/results.csv',
      '/api/admin/trips',
      '/api/admin/trips/{id}',
      '/api/admin/twin-suggestions',
      '/api/admin/twin-suggestions/{id}/accept',
      '/api/admin/twin-suggestions/{id}/dismiss',
      '/api/admin/users',
      '/api/admin/users/{id}',
      '/api/admin/users/{id}/suspensions/{role}/lift',
      '/api/auth/login',
      '/api/auth/login/totp',
      '/api/auth/logout',
      '/api/auth/me',
      '/api/auth/password-reset',
      '/api/auth/password-reset/confirm',
      '/api/auth/password-reset/verify',
      '/api/auth/refresh',
      '/api/auth/register',
      '/api/auth/verify-email',
      '/api/auth/verify-email/resend',
      '/api/avatars',
      '/api/avatars/{id}',
      '/api/avatars/{id}/image',
      '/api/campus-parkings',
      '/api/campus-parkings/{id}',
      '/api/catalogs/travel-preferences',
      '/api/catalogs/vehicle-brands',
      '/api/catalogs/vehicle-colors',
      '/api/faq-topics',
      '/api/faqs',
      '/api/faqs/{id}',
      '/api/health',
      '/api/incidents',
      '/api/incidents/{id}',
      '/api/incidents/{id}/review',
      '/api/incidents/{id}/review/release',
      '/api/incidents/{id}/review/start',
      '/api/legal-documents/{type}',
      '/api/notifications/{id}/read',
      '/api/places',
      '/api/places/reverse',
      '/api/places/{id}',
      '/api/requests/{id}',
      '/api/requests/{id}/accept',
      '/api/requests/{id}/arrive',
      '/api/requests/{id}/board',
      '/api/requests/{id}/cancel',
      '/api/requests/{id}/driver-delay',
      '/api/requests/{id}/drop-off',
      '/api/requests/{id}/leave-delayed',
      '/api/requests/{id}/no-show',
      '/api/requests/{id}/reject',
      '/api/requests/{id}/relocation-options',
      '/api/settings',
      '/api/shares/{token}',
      '/api/support/messages',
      '/api/trips',
      '/api/trips/plan',
      '/api/trips/search',
      '/api/trips/vehicle-changes',
      '/api/trips/{id}',
      '/api/trips/{id}/cancel',
      '/api/trips/{id}/chat/report',
      '/api/trips/{id}/contacts',
      '/api/trips/{id}/conversation',
      '/api/trips/{id}/finish',
      '/api/trips/{id}/messages',
      '/api/trips/{id}/messages/read',
      '/api/trips/{id}/route',
      '/api/trips/{id}/start',
      '/api/trips/{tripId}/incidents',
      '/api/trips/{tripId}/incidents/after-trip',
      '/api/trips/{tripId}/participants',
      '/api/trips/{tripId}/participants/{userId}',
      '/api/trips/{tripId}/position',
      '/api/trips/{tripId}/positions',
      '/api/trips/{tripId}/requests',
      '/api/trips/{tripId}/reviews',
      '/api/trips/{tripId}/share',
      '/api/users',
      '/api/users/me',
      '/api/users/me/account-deletion',
      '/api/users/me/account-deletion/confirm',
      '/api/users/me/account-deletion/verify',
      '/api/users/me/active-mode',
      '/api/users/me/consents',
      '/api/users/me/consents/location',
      '/api/users/me/conversations',
      '/api/users/me/data-export',
      '/api/users/me/data-export/confirm',
      '/api/users/me/driver-declaration',
      '/api/users/me/driver-status',
      '/api/users/me/impact',
      '/api/users/me/incidents',
      '/api/users/me/legal-acceptances',
      '/api/users/me/legal-documents/pending',
      '/api/users/me/notifications',
      '/api/users/me/notifications/read',
      '/api/users/me/pending-reviews',
      '/api/users/me/phone-verification',
      '/api/users/me/phone-verification/confirm',
      '/api/users/me/profiles/{profile}',
      '/api/users/me/publishing-status',
      '/api/users/me/push-tokens',
      '/api/users/me/rating',
      '/api/users/me/requesting-status',
      '/api/users/me/requests',
      '/api/users/me/reviews',
      '/api/users/me/totp',
      '/api/users/me/totp/confirm',
      '/api/users/me/totp/disable',
      '/api/users/me/totp/email-code',
      '/api/users/me/trip-entries',
      '/api/users/me/trips',
      '/api/users/{id}',
      '/api/users/{id}/account-access',
      '/api/users/{id}/driver-rating',
      '/api/users/{id}/driver-reviews',
      '/api/users/{id}/profiles/{profile}',
      '/api/users/{id}/totp/reset',
      '/api/vehicles',
      '/api/vehicles/{id}',
      '/api/vehicles/{id}/declaration',
      '/api/vehicles/{id}/upcoming-trips',
    ]);
  });

  it('docs/api/openapi.json is up to date (if not: npm run openapi)', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/docs/openapi.json')
      .expect(200);

    const committed: unknown = JSON.parse(
      readFileSync(COMMITTED_OPENAPI, 'utf8'),
    );
    expect(response.body).toEqual(committed);
  });
});
