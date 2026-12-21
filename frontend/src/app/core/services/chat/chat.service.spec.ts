import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiError } from '../../models/api-error.model';
import { Conversation } from '../../models/chat.model';
import {
  ChatService,
  conversationIdOf,
  isSameConversation,
  parseConversationId,
} from './chat.service';

describe('ChatService', () => {
  let chat: ChatService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    chat = TestBed.inject(ChatService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function expectUnreadQuery(total: string) {
    const request = http.expectOne((req) => req.url === '/api/users/me/conversations');
    expect(request.request.params.get('hasUnread')).toBe('true');
    expect(request.request.params.get('limit')).toBe('1');
    request.flush([], { headers: { 'X-Total-Count': total } });
  }

  it('knows whether there are new messages from X-Total-Count', async () => {
    const refreshing = chat.refreshUnread();
    expectUnreadQuery('2');
    await refreshing;
    expect(chat.hasUnread()).toBe(true);
    expect(chat.unreadConversationCount()).toBe(2);

    const again = chat.refreshUnread();
    expectUnreadQuery('0');
    await again;
    expect(chat.hasUnread()).toBe(false);
    expect(chat.unreadConversationCount()).toBe(0);
  });

  // La versión de llegada anima la pestaña Mensajes: solo cuando el número
  // crece después de la primera consulta (al abrir no es una llegada)
  it('counts an arrival only when the number grows after the first check', async () => {
    const refreshUnread = async (total: string) => {
      const refreshing = chat.refreshUnread();
      expectUnreadQuery(total);
      await refreshing;
    };

    await refreshUnread('2');
    expect(chat.arrivalVersion()).toBe(0);

    await refreshUnread('3');
    expect(chat.arrivalVersion()).toBe(1);

    await refreshUnread('3');
    expect(chat.arrivalVersion()).toBe(1);

    await refreshUnread('1');
    expect(chat.arrivalVersion()).toBe(1);

    await refreshUnread('2');
    expect(chat.arrivalVersion()).toBe(2);
  });

  it('knows the trip in progress and the role in it', async () => {
    // Hasta la primera respuesta, el coche de la navegación no sabe qué enseñar
    expect(chat.liveTripKnown()).toBe(false);
    const refreshing = chat.refreshLiveTrip();
    const request = http.expectOne((req) => req.url === '/api/users/me/conversations');
    expect(request.request.params.get('tripStatus')).toBe('in_progress');
    expect(request.request.params.get('limit')).toBe('1');
    request.flush([{ trip: { id: 't1' }, myRole: 'passenger' }]);
    await refreshing;
    expect(chat.liveTrip()).toEqual({ tripId: 't1', myRole: 'passenger' });
    expect(chat.liveTripKnown()).toBe(true);

    const ended = chat.refreshLiveTrip();
    http.expectOne((req) => req.url === '/api/users/me/conversations').flush([]);
    await ended;
    expect(chat.liveTrip()).toBeNull();
  });

  it('keeps the trip in progress as it was when the check fails', async () => {
    const refreshing = chat.refreshLiveTrip();
    http
      .expectOne((req) => req.url === '/api/users/me/conversations')
      .flush(null, { status: 500, statusText: 'Error' });
    await refreshing;
    expect(chat.liveTrip()).toBeNull();
    // Aunque falle, ya no espera (el coche no se queda cargando)
    expect(chat.liveTripKnown()).toBe(true);
  });

  it('keeps the dot as it was when the check fails', async () => {
    const refreshing = chat.refreshUnread();
    http
      .expectOne((req) => req.url === '/api/users/me/conversations')
      .flush(null, { status: 500, statusText: 'Error' });
    await refreshing;
    expect(chat.hasUnread()).toBe(false);
  });

  it('lists the conversations and the messages, only the new ones with after', async () => {
    const conversations = chat.listConversations();
    http.expectOne((req) => req.url === '/api/users/me/conversations').flush([{ id: 't1' }]);
    await expect(conversations).resolves.toEqual([{ id: 't1' }]);

    const all = chat.listMessages({ tripId: 't1' });
    const first = http.expectOne((req) => req.url === '/api/trips/t1/messages');
    expect(first.request.params.has('after')).toBe(false);
    expect(first.request.params.has('passengerId')).toBe(false);
    first.flush([{ id: 'm1' }]);
    await expect(all).resolves.toEqual([{ id: 'm1' }]);

    const newer = chat.listMessages({ tripId: 't1', passengerId: 'p1' }, 'm1');
    const second = http.expectOne((req) => req.url === '/api/trips/t1/messages');
    expect(second.request.params.get('after')).toBe('m1');
    expect(second.request.params.get('passengerId')).toBe('p1');
    second.flush([]);
    await expect(newer).resolves.toEqual([]);
  });

  it('loads a conversation page and reads its total from the pagination header', async () => {
    const pagePromise = chat.listConversationsPage({
      offset: 10,
      limit: 10,
      hasUnread: true,
    });
    const request = http.expectOne((req) => req.url === '/api/users/me/conversations');
    expect(request.request.params.get('offset')).toBe('10');
    expect(request.request.params.get('limit')).toBe('10');
    expect(request.request.params.get('hasUnread')).toBe('true');
    request.flush([{ id: 't2' }], { headers: { 'X-Total-Count': '13' } });

    await expect(pagePromise).resolves.toEqual({ items: [{ id: 't2' }], total: 13 });
  });

  it('sends a message and marks the conversation as read', async () => {
    const ref = { tripId: 't1', passengerId: 'p1' };
    const sending = chat.send(ref, { quickReply: 'at_pickup' });
    const post = http.expectOne('/api/trips/t1/messages?passengerId=p1');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({ quickReply: 'at_pickup' });
    post.flush({ id: 'm2' });
    await expect(sending).resolves.toEqual({ id: 'm2' });

    const reading = chat.markRead(ref);
    const put = http.expectOne('/api/trips/t1/messages/read?passengerId=p1');
    expect(put.request.method).toBe('PUT');
    put.flush(null, { status: 204, statusText: 'No Content' });
    await reading;
    expect(chat.lastRead()).toEqual(ref);
    // Después, vuelve a mirar si queda algo nuevo
    expectUnreadQuery('0');
  });

  it('reports the chat with its reason', async () => {
    const reporting = chat.reportChat({ tripId: 't1', passengerId: 'p1' }, 'Me ha insultado');
    const post = http.expectOne('/api/trips/t1/chat/report?passengerId=p1');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({ reason: 'Me ha insultado' });
    post.flush({ id: 'i1' }, { status: 201, statusText: 'Created' });
    await expect(reporting).resolves.toBeUndefined();
  });

  it('lists whom can be called from the chat', async () => {
    const contact = { id: 'u1', name: 'Lucía C.', phone: '+34600111222', role: 'driver' };
    const listing = chat.listContacts({ tripId: 't1' });
    http.expectOne('/api/trips/t1/contacts').flush([contact]);
    await expect(listing).resolves.toEqual([contact]);
  });

  it('gets a single conversation by trip and passenger', async () => {
    const conversation = { trip: { id: 't1' }, myRole: 'driver' };
    const promise = chat.getConversation({ tripId: 't1', passengerId: 'p1' });
    const req = http.expectOne('/api/trips/t1/conversation?passengerId=p1');
    expect(req.request.method).toBe('GET');
    req.flush(conversation);
    await expect(promise).resolves.toEqual(conversation);
  });

  it('throws an ApiError when a request fails', async () => {
    const sending = chat.send({ tripId: 't1' }, { text: 'Hola' });
    http
      .expectOne('/api/trips/t1/messages')
      .flush({ code: 'CHAT_CLOSED' }, { status: 409, statusText: 'Conflict' });
    await expect(sending).rejects.toBeInstanceOf(ApiError);
  });
});

describe('conversation ids', () => {
  const conversation = { trip: { id: 't1' }, passenger: { id: 'p1' } } as Conversation;

  it('joins and splits the trip and the passenger', () => {
    expect(conversationIdOf({ tripId: 't1', passengerId: 'p1' })).toBe('t1:p1');
    expect(conversationIdOf({ tripId: 't1', passengerId: null })).toBe('t1');
    expect(parseConversationId('t1:p1')).toEqual({ tripId: 't1', passengerId: 'p1' });
    expect(parseConversationId('t1')).toEqual({ tripId: 't1' });
  });

  it('matches a conversation with or without the passenger', () => {
    expect(isSameConversation(conversation, { tripId: 't1' })).toBe(true);
    expect(isSameConversation(conversation, { tripId: 't1', passengerId: 'p1' })).toBe(true);
    expect(isSameConversation(conversation, { tripId: 't1', passengerId: 'p2' })).toBe(false);
    expect(isSameConversation(conversation, { tripId: 't2' })).toBe(false);
  });
});
