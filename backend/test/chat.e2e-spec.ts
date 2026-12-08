import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { ChatRetentionScheduler } from '../src/modules/chat/chat-retention.scheduler';
import { RequestsService } from '../src/modules/requests/requests.service';
import { TripsService } from '../src/modules/trips/trips.service';
import { UsersService } from '../src/modules/users/users.service';
import { VehiclesService } from '../src/modules/users/vehicles.service';
import { registerUser } from './support/accounts';
import { deleteTestUsers } from './support/cleanup';
import { publishableDeparture, setDepartureIn } from './support/trips';

const EMAIL_PREFIX = 'chat-e2e-';
const PASSWORD = 'secret-password';
// El P1 del campus (un parking real: los dos ven el campus tal cual)
const UAL_CAMPUS = {
  type: 'Point' as const,
  coordinates: [-2.401719, 36.828856],
};
const ALMERIA_CENTRE = {
  type: 'Point' as const,
  coordinates: [-2.4637, 36.8381],
};

interface Session {
  id: string;
  accessToken: string;
}

interface Message {
  id: string;
  kind: string;
  text: string | null;
  quickReply: string | null;
  author: { name: string };
  authorRole: string;
  readByAll: boolean;
  isShared: boolean;
}

describe('Chat API (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
  });

  afterEach(async () => {
    await deleteTestUsers(dataSource, EMAIL_PREFIX);
  });

  afterAll(async () => {
    await app.close();
  });

  function api(
    method: 'get' | 'post' | 'put',
    path: string,
    session: Session,
  ): request.Test {
    return request(app.getHttpServer())
      [method](`/api${path}`)
      .set('Authorization', `Bearer ${session.accessToken}`);
  }

  async function sessionFor(
    name: string,
    profiles: string[],
  ): Promise<Session> {
    const email = `${EMAIL_PREFIX}${name}@ual.es`;
    await registerUser(app, { name, email, password: PASSWORD, profiles });
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const body = response.body as { accessToken: string; user: { id: string } };
    return { id: body.user.id, accessToken: body.accessToken };
  }

  // Viaje de dan con pia aceptada y leo pendiente
  async function confirmedTrip(): Promise<{
    tripId: string;
    dan: Session;
    pia: Session;
    leo: Session;
    leoRequestId: string;
  }> {
    const [dan, pia, leo] = await Promise.all([
      sessionFor('dan', ['driver']),
      sessionFor('pia', ['passenger']),
      sessionFor('leo', ['passenger']),
    ]);
    await dataSource.query(
      `UPDATE users SET first_name = 'Pía', last_name = 'Ruiz' WHERE id = $1`,
      [pia.id],
    );
    await app.get(UsersService).declareDriverLicense(dan.id);
    const vehicle = await app.get(VehiclesService).register(dan.id, {
      plate: '9701BCD',
      capacity: 4,
      brand: 'Seat',
      model: 'Ibiza',
      color: 'blue',
      engine: 'hybrid',
    });
    const { trip } = await app.get(TripsService).publish(dan.id, {
      vehicleId: vehicle.id,
      origin: ALMERIA_CENTRE,
      destination: UAL_CAMPUS,
      originName: 'Almería centro',
      destinationName: 'Campus UAL',
      departureAt: publishableDeparture(),
      offeredSeats: 3,
    });
    const requests = app.get(RequestsService);
    const { request: accepted } = await requests.request(pia.id, trip.id, {
      pickupContext: {
        direction: 'to-campus',
        pickupLocation: { type: 'Point', coordinates: [-2.44, 36.835] },
        pickupName: 'Rambla de Belén',
      },
    });
    await requests.accept(dan.id, accepted.id);
    const { request: pending } = await requests.request(leo.id, trip.id);
    return { tripId: trip.id, dan, pia, leo, leoRequestId: pending.id };
  }

  // La ruta de la conversación con un pasajero (la que indica el conductor)
  const withPassenger = (path: string, passenger: Session) =>
    `${path}${path.includes('?') ? '&' : '?'}passengerId=${passenger.id}`;

  it('lets the driver and the accepted passengers talk, and only them', async () => {
    const { tripId, dan, pia, leo } = await confirmedTrip();

    await api('post', `/trips/${tripId}/messages`, pia)
      .send({ text: '  Estoy en el portal  ' })
      .expect(201);
    const sent = await api(
      'post',
      withPassenger(`/trips/${tripId}/messages`, pia),
      dan,
    )
      .send({ quickReply: 'on_my_way' })
      .expect(201);
    expect(sent.body).toMatchObject({
      '@type': 'ChatMessage',
      kind: 'quick',
      text: null,
      quickReply: 'on_my_way',
      authorRole: 'driver',
    });

    const listed = await api(
      'get',
      withPassenger(`/trips/${tripId}/messages`, pia),
      dan,
    ).expect(200);
    expect(listed.headers['x-total-count']).toBe('2');
    const messages = listed.body as Message[];
    expect(messages.map(({ kind, text }) => [kind, text])).toEqual([
      ['text', 'Estoy en el portal'],
      ['quick', null],
    ]);
    expect(messages[0]).toMatchObject({
      author: { name: 'Pía' },
      authorRole: 'passenger',
    });

    const newer = await api(
      'get',
      `/trips/${tripId}/messages?after=${messages[0].id}`,
      pia,
    ).expect(200);
    expect((newer.body as Message[]).map(({ id }) => id)).toEqual([
      messages[1].id,
    ]);

    // leo solo tiene la solicitud pendiente
    const notAllowed = await api('post', `/trips/${tripId}/messages`, leo)
      .send({ text: 'Hola' })
      .expect(403);
    expect(notAllowed.body).toMatchObject({ code: 'CHAT_NOT_ALLOWED' });
    await api('get', `/trips/${tripId}/messages`, leo).expect(403);
    await api(
      'get',
      '/trips/00000000-0000-4000-8000-000000000000/messages',
      dan,
    ).expect(404);
  });

  it('counts the unread messages until the conversation is read', async () => {
    const { tripId, dan, pia } = await confirmedTrip();
    await api('post', `/trips/${tripId}/messages`, pia)
      .send({ text: 'Hola' })
      .expect(201);
    await api('post', `/trips/${tripId}/messages`, pia)
      .send({ text: '¿A qué hora?' })
      .expect(201);

    const unread = await api(
      'get',
      '/users/me/conversations?hasUnread=true&limit=1',
      dan,
    ).expect(200);
    expect(unread.headers['x-total-count']).toBe('1');
    expect(unread.body).toEqual([
      expect.objectContaining({
        '@type': 'Conversation',
        id: `${tripId}:${pia.id}`,
        href: `/api/trips/${tripId}/messages?passengerId=${pia.id}`,
        myRole: 'driver',
        passenger: { id: pia.id, name: 'Pía', avatarKey: null },
        unreadCount: 2,
        isOpen: true,
        lastMessage: expect.objectContaining({
          text: '¿A qué hora?',
        }) as unknown,
        // La cabecera, con el trayecto de Pía: su recogida, nunca la casa
        // del conductor
        trip: expect.objectContaining({
          originName: 'Rambla de Belén',
          destinationName: 'Campus UAL',
          status: 'confirmed',
          driverName: 'dan',
          driverAvatarKey: null,
        }) as unknown,
      }),
    ]);
    // Lo que escribe uno no cuenta como no leído para él
    const own = await api('get', '/users/me/conversations', pia).expect(200);
    expect(own.body).toEqual([
      expect.objectContaining({ myRole: 'passenger', unreadCount: 0 }),
    ]);

    await api(
      'put',
      withPassenger(`/trips/${tripId}/messages/read`, pia),
      dan,
    ).expect(204);

    const afterRead = await api(
      'get',
      '/users/me/conversations?hasUnread=true',
      dan,
    ).expect(200);
    expect(afterRead.headers['x-total-count']).toBe('0');
  });

  it('marks own messages as read when the other person has read the conversation', async () => {
    const { tripId, dan, pia } = await confirmedTrip();

    const sent = await api('post', `/trips/${tripId}/messages`, pia)
      .send({ text: 'Hola, ¿dónde estás?' })
      .expect(201);
    expect(sent.body).toMatchObject({ readByAll: false });

    const piaMessagesBefore = await api(
      'get',
      `/trips/${tripId}/messages`,
      pia,
    ).expect(200);
    expect((piaMessagesBefore.body as Message[])[0]).toMatchObject({
      readByAll: false,
    });

    await api(
      'put',
      withPassenger(`/trips/${tripId}/messages/read`, pia),
      dan,
    ).expect(204);

    const piaMessagesAfter = await api(
      'get',
      `/trips/${tripId}/messages`,
      pia,
    ).expect(200);
    expect((piaMessagesAfter.body as Message[])[0]).toMatchObject({
      readByAll: true,
    });

    const danMessages = await api(
      'get',
      withPassenger(`/trips/${tripId}/messages`, pia),
      dan,
    ).expect(200);
    expect((danMessages.body as Message[])[0]).toMatchObject({
      readByAll: false,
    });
  });

  it('lists only the conversation of the trip in progress with tripStatus', async () => {
    const { tripId, dan, pia } = await confirmedTrip();
    const path = '/users/me/conversations?tripStatus=in_progress&limit=1';

    const before = await api('get', path, pia).expect(200);
    expect(before.headers['x-total-count']).toBe('0');

    await setDepartureIn(dataSource, tripId, 5);
    await app.get(TripsService).start(dan.id, tripId);

    const during = await api('get', path, pia).expect(200);
    expect(during.body).toEqual([
      expect.objectContaining({
        id: `${tripId}:${pia.id}`,
        myRole: 'passenger',
      }),
    ]);
    await api('get', '/users/me/conversations?tripStatus=nope', pia).expect(
      400,
    );
  });

  it('lets the driver send text and quick replies while the trip is in progress', async () => {
    const { tripId, dan, pia } = await confirmedTrip();
    await setDepartureIn(dataSource, tripId, 5);
    await app.get(TripsService).start(dan.id, tripId);

    // Puede estar parado: el texto también se admite
    await api('post', withPassenger(`/trips/${tripId}/messages`, pia), dan)
      .send({ text: 'Llego ya' })
      .expect(201);
    await api('post', withPassenger(`/trips/${tripId}/messages`, pia), dan)
      .send({ quickReply: 'at_pickup' })
      .expect(201);
    await api('post', `/trips/${tripId}/messages`, pia)
      .send({ text: 'Bajo' })
      .expect(201);
  });

  it('closes the chat of a passenger who got off, while the trip goes on for the others', async () => {
    const { tripId, dan, pia, leo, leoRequestId } = await confirmedTrip();
    await app.get(RequestsService).accept(dan.id, leoRequestId);
    await setDepartureIn(dataSource, tripId, 5);
    await app.get(TripsService).start(dan.id, tripId);
    // pia ya se ha bajado: su plaza, cerrada
    await dataSource.query(
      `UPDATE requests SET status = 'completed', dropped_off_at = now(), dropped_off_by = 'driver'
        WHERE trip_id = $1 AND passenger_id = $2`,
      [tripId, pia.id],
    );

    const fromPia = await api('post', `/trips/${tripId}/messages`, pia)
      .send({ text: 'Gracias' })
      .expect(409);
    expect(fromPia.body).toMatchObject({ code: 'CHAT_CLOSED' });
    await api('post', withPassenger(`/trips/${tripId}/messages`, pia), dan)
      .send({ text: 'Hasta otra' })
      .expect(409);
    // Con leo, que sigue a bordo, el chat sigue abierto
    await api('post', withPassenger(`/trips/${tripId}/messages`, leo), dan)
      .send({ quickReply: 'on_my_way' })
      .expect(201);
    const conversation = await api(
      'get',
      withPassenger(`/trips/${tripId}/conversation`, pia),
      dan,
    ).expect(200);
    expect(conversation.body).toMatchObject({ isOpen: false });
  });

  it('closes the chat 24 h after the trip finishes, and keeps it readable', async () => {
    const { tripId, dan, pia } = await confirmedTrip();
    await api('post', `/trips/${tripId}/messages`, pia)
      .send({ text: 'Gracias' })
      .expect(201);
    await setDepartureIn(dataSource, tripId, 5);
    const trips = app.get(TripsService);
    await trips.start(dan.id, tripId);
    await trips.finish(dan.id, tripId);
    await dataSource.query(
      `UPDATE trips SET finished_at = now() - interval '25 hours' WHERE id = $1`,
      [tripId],
    );

    const closed = await api(
      'post',
      withPassenger(`/trips/${tripId}/messages`, pia),
      dan,
    )
      .send({ quickReply: 'on_my_way' })
      .expect(409);
    expect(closed.body).toMatchObject({ code: 'CHAT_CLOSED' });
    const listed = await api('get', `/trips/${tripId}/messages`, pia).expect(
      200,
    );
    expect(listed.body).toHaveLength(1);
    const conversations = await api(
      'get',
      '/users/me/conversations',
      dan,
    ).expect(200);
    expect(conversations.body).toEqual([
      expect.objectContaining({ isOpen: false }),
    ]);
  });

  it('gives the phones to call only while the trip is in progress: the driver to the passenger and the accepted passengers to the driver', async () => {
    const { tripId, dan, pia, leo } = await confirmedTrip();
    // Verificado y compartido (lo normal para poder llamar), salvo que se diga
    const setPhone = (
      id: string,
      phone: string,
      isVerified: boolean,
      isShared = true,
    ) =>
      dataSource.query(
        `UPDATE users SET phone = $2, phone_verified_at = $3, share_phone = $4
          WHERE id = $1`,
        [id, phone, isVerified ? new Date() : null, isShared],
      );
    const contactsOf = async (session: Session) =>
      (
        await api(
          'get',
          session === dan
            ? withPassenger(`/trips/${tripId}/contacts`, pia)
            : `/trips/${tripId}/contacts`,
          session,
        ).expect(200)
      ).body as unknown[];
    await setPhone(dan.id, '+34600111222', true);
    await setPhone(pia.id, '+34600333444', true);
    await setPhone(leo.id, '+34600555666', true);

    // Confirmado, todavía no: hasta la recogida, el chat
    expect(await contactsOf(pia)).toEqual([]);
    expect(await contactsOf(dan)).toEqual([]);

    await setDepartureIn(dataSource, tripId, 5);
    const trips = app.get(TripsService);
    await trips.start(dan.id, tripId);

    const forPia = await api('get', `/trips/${tripId}/contacts`, pia).expect(
      200,
    );
    expect(forPia.headers['x-total-count']).toBe('1');
    expect(forPia.body).toEqual([
      {
        '@type': 'ChatContact',
        id: dan.id,
        name: 'dan',
        phone: '+34600111222',
        role: 'driver',
      },
    ]);
    // leo solo tiene la solicitud pendiente: ni el conductor puede pedir su
    // teléfono ni él el del conductor
    const notPassenger = await api(
      'get',
      withPassenger(`/trips/${tripId}/contacts`, leo),
      dan,
    ).expect(400);
    expect(notPassenger.body).toMatchObject({ code: 'CHAT_PASSENGER_INVALID' });
    expect(await contactsOf(dan)).toEqual([
      expect.objectContaining({
        id: pia.id,
        name: 'Pía',
        role: 'passenger',
      }),
    ]);
    // Sin pasajero (las pantallas del viaje), todos sus pasajeros aceptados
    const forDan = await api('get', `/trips/${tripId}/contacts`, dan).expect(
      200,
    );
    expect(forDan.body).toEqual([expect.objectContaining({ id: pia.id })]);
    await api('get', `/trips/${tripId}/contacts`, leo).expect(403);

    // Sin verificar, no se da
    await setPhone(dan.id, '+34600111222', false);
    expect(await contactsOf(pia)).toEqual([]);

    // Verificado pero sin compartirlo, tampoco: compartirlo es voluntario
    await setPhone(dan.id, '+34600111222', true, false);
    expect(await contactsOf(pia)).toEqual([]);

    // Verificado y compartido otra vez, sí; con el viaje terminado, ya no
    await setPhone(dan.id, '+34600111222', true);
    expect(await contactsOf(pia)).toHaveLength(1);
    await trips.finish(dan.id, tripId);
    expect(await contactsOf(pia)).toEqual([]);
  });

  it('validates the message and limits how many are sent', async () => {
    const { tripId, pia } = await confirmedTrip();
    const invalid = [
      {},
      { text: '   ' },
      { quickReply: 'hurry_up' },
      { text: 'Hola', quickReply: 'on_my_way' },
    ];
    for (const body of invalid) {
      const response = await api('post', `/trips/${tripId}/messages`, pia)
        .send(body)
        .expect(400);
      expect(response.body).toMatchObject({ '@type': 'ValidationError' });
    }

    await dataSource.query(
      `INSERT INTO chat_messages (trip_id, author_id, kind, body)
       SELECT $1, $2, 'text', 'Hola' FROM generate_series(1, 20)`,
      [tripId, pia.id],
    );
    const limited = await api('post', `/trips/${tripId}/messages`, pia)
      .send({ text: 'Uno más' })
      .expect(429);
    expect(limited.body).toMatchObject({ code: 'CHAT_RATE_LIMITED' });
  });

  it('deletes the messages 30 days after the trip finishes', async () => {
    const { tripId, dan, pia } = await confirmedTrip();
    await api('post', `/trips/${tripId}/messages`, pia)
      .send({ text: 'Gracias por el viaje' })
      .expect(201);
    await api(
      'put',
      withPassenger(`/trips/${tripId}/messages/read`, pia),
      dan,
    ).expect(204);
    await setDepartureIn(dataSource, tripId, 5);
    const trips = app.get(TripsService);
    await trips.start(dan.id, tripId);
    await trips.finish(dan.id, tripId);
    const retention = app.get(ChatRetentionScheduler);

    // Recién terminado: se conservan
    await expect(retention.purgeExpired()).resolves.toBe(0);

    await dataSource.query(
      `UPDATE trips SET finished_at = now() - interval '31 days' WHERE id = $1`,
      [tripId],
    );
    await expect(retention.purgeExpired()).resolves.toBe(1);

    const [counts] = await dataSource.query<
      { messages: number; reads: number }[]
    >(
      `SELECT (SELECT COUNT(*)::int FROM chat_messages WHERE trip_id = $1) AS messages,
              (SELECT COUNT(*)::int FROM chat_reads WHERE trip_id = $1) AS reads`,
      [tripId],
    );
    expect(counts).toEqual({ messages: 0, reads: 0 });
  });

  it('reports the chat with a copy of the conversation, as an incident that cancels nothing', async () => {
    const { tripId, dan, pia, leo } = await confirmedTrip();
    await api('post', withPassenger(`/trips/${tripId}/messages`, pia), dan)
      .send({ text: 'Mensaje ofensivo' })
      .expect(201);
    await api('post', `/trips/${tripId}/messages`, pia)
      .send({ quickReply: 'where_are_you' })
      .expect(201);
    const report = (session: Session, reason = 'Me ha insultado en el chat') =>
      api('post', `/trips/${tripId}/chat/report`, session).send({ reason });

    const reported = await report(pia).expect(201);
    const incident = reported.body as { id: string; href: string };
    expect(reported.headers.location).toBe(incident.href);
    expect(reported.body).toMatchObject({
      '@type': 'Incident',
      source: 'chat',
      category: 'chat_behavior',
      reporter: expect.objectContaining({ role: 'passenger' }) as unknown,
    });
    const [row] = await dataSource.query<
      {
        chat_message_id: string | null;
        description: string;
        request_id: string | null;
      }[]
    >(
      `SELECT chat_message_id, description, request_id FROM incidents WHERE id = $1`,
      [incident.id],
    );
    expect(row).toMatchObject({ chat_message_id: null, request_id: null });
    expect(row.description).toContain(
      'Chat del viaje denunciado. Motivo: Me ha insultado en el chat',
    );
    expect(row.description).toContain('dan (conductor): Mensaje ofensivo');
    expect(row.description).toContain(
      'Pía (pasajero): ¿Dónde estás? (respuesta rápida)',
    );
    // No cancela nada: el viaje sigue igual
    const [trip] = await dataSource.query<{ status: string }[]>(
      `SELECT status FROM trips WHERE id = $1`,
      [tripId],
    );
    expect(trip.status).toBe('confirmed');

    // Se puede volver a denunciar (pueden llegar mensajes nuevos), también el
    // conductor; quien no está en el chat, no
    await report(pia).expect(201);
    await api('post', withPassenger(`/trips/${tripId}/chat/report`, pia), dan)
      .send({ reason: 'Me ha insultado en el chat' })
      .expect(201);
    await report(leo).expect(403);
    await report(pia, 'corto').expect(400);
  });

  it('records chat_message.sent without the text', async () => {
    const { tripId, pia } = await confirmedTrip();
    const sent = await api('post', `/trips/${tripId}/messages`, pia)
      .send({ text: 'Mi portal es el 12' })
      .expect(201);

    const [event] = await dataSource.query<
      { payload: Record<string, unknown> }[]
    >(
      `SELECT payload FROM events WHERE source_entity_id = $1 AND type = 'chat_message.sent'`,
      [(sent.body as { id: string }).id],
    );
    expect(event.payload).toMatchObject({
      tripId,
      passengerId: pia.id,
      authorId: pia.id,
      authorRole: 'passenger',
      kind: 'text',
      quickReply: null,
    });
    expect(JSON.stringify(event.payload)).not.toContain('portal');
  });
  it('keeps a direct conversation between the driver and each accepted passenger', async () => {
    const { tripId, dan, pia, leo, leoRequestId } = await confirmedTrip();
    await app.get(RequestsService).accept(dan.id, leoRequestId);

    await api('post', `/trips/${tripId}/messages`, pia)
      .send({ text: 'Soy Pía' })
      .expect(201);
    await api('post', withPassenger(`/trips/${tripId}/messages`, leo), dan)
      .send({ text: 'Hola, Leo' })
      .expect(201);

    // Cada pasajero solo ve su conversación con el conductor
    const forLeo = await api('get', `/trips/${tripId}/messages`, leo).expect(
      200,
    );
    expect((forLeo.body as Message[]).map(({ text }) => text)).toEqual([
      'Hola, Leo',
    ]);
    const forPia = await api(
      'get',
      withPassenger(`/trips/${tripId}/messages`, pia),
      pia,
    ).expect(200);
    expect((forPia.body as Message[]).map(({ text }) => text)).toEqual([
      'Soy Pía',
    ]);
    // Ni puede pedir la del otro
    const other = await api(
      'get',
      withPassenger(`/trips/${tripId}/messages`, leo),
      pia,
    ).expect(403);
    expect(other.body).toMatchObject({ code: 'CHAT_NOT_ALLOWED' });

    // El conductor tiene una conversación por pasajero y dice con quién habla
    const conversations = await api(
      'get',
      '/users/me/conversations',
      dan,
    ).expect(200);
    expect(conversations.headers['x-total-count']).toBe('2');
    const rows = conversations.body as {
      passenger: { id: string };
      unreadCount: number;
    }[];
    expect(
      Object.fromEntries(
        rows.map(({ passenger, unreadCount }) => [passenger.id, unreadCount]),
      ),
    ).toEqual({ [leo.id]: 0, [pia.id]: 1 });
    const missing = await api('get', `/trips/${tripId}/messages`, dan).expect(
      400,
    );
    expect(missing.body).toMatchObject({ code: 'CHAT_PASSENGER_INVALID' });
    await api(
      'get',
      withPassenger(`/trips/${tripId}/conversation`, dan),
      dan,
    ).expect(400);
    const conversation = await api(
      'get',
      withPassenger(`/trips/${tripId}/conversation`, leo),
      dan,
    ).expect(200);
    expect(conversation.body).toMatchObject({
      id: `${tripId}:${leo.id}`,
      passenger: { id: leo.id, name: 'leo' },
      lastMessage: { text: 'Hola, Leo' },
    });
  });

  it('shows the former shared chat as read only in every conversation of the trip', async () => {
    const { tripId, dan, pia, leo, leoRequestId } = await confirmedTrip();
    await app.get(RequestsService).accept(dan.id, leoRequestId);
    // Un mensaje del chat común anterior (sin pasajero)
    await dataSource.query(
      `INSERT INTO chat_messages (trip_id, author_id, kind, body, created_at)
       VALUES ($1, $2, 'text', 'Salgo a las 8', now() - interval '1 hour')`,
      [tripId, dan.id],
    );
    await api('post', `/trips/${tripId}/messages`, pia)
      .send({ text: 'Vale' })
      .expect(201);

    const forPia = await api('get', `/trips/${tripId}/messages`, pia).expect(
      200,
    );
    expect(
      (forPia.body as Message[]).map(({ text, isShared }) => [text, isShared]),
    ).toEqual([
      ['Salgo a las 8', true],
      ['Vale', false],
    ]);
    const forLeo = await api('get', `/trips/${tripId}/messages`, leo).expect(
      200,
    );
    expect(forLeo.body).toEqual([
      expect.objectContaining({ text: 'Salgo a las 8', isShared: true }),
    ]);
    // No cuenta como no leído, pero sí como último mensaje
    const conversations = await api(
      'get',
      '/users/me/conversations',
      leo,
    ).expect(200);
    expect(conversations.body).toEqual([
      expect.objectContaining({
        unreadCount: 0,
        lastMessage: expect.objectContaining({
          text: 'Salgo a las 8',
          isShared: true,
        }) as unknown,
      }),
    ]);
  });
});
