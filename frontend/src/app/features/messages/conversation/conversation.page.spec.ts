import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { signal, TemplateRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { ModalController, provideIonicAngular } from '@ionic/angular';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { ApiError, NETWORK_ERROR } from '../../../core/models/api-error.model';
import { ChatMessage, Conversation } from '../../../core/models/chat.model';
import { User } from '../../../core/models/user.model';
import { AuthService } from '../../../core/services/auth/auth.service';
import { ChatService } from '../../../core/services/chat/chat.service';
import { HeadingContentService } from '../../../core/services/ui/heading-content.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import { CHAT_POLL_INTERVAL_MS, ConversationPage } from './conversation.page';

// La conversación del conductor (yo) con Pía
const REF = { tripId: 't1', passengerId: 'u2' };
const CONVERSATION: Conversation = {
  id: 't1:u2',
  trip: {
    id: 't1',
    originName: 'Roquetas de Mar',
    destinationName: 'Campus UAL',
    departureAt: '2026-11-04T06:00:00.000Z',
    status: 'confirmed',
    driverName: 'Lucía Cortés',
    driverAvatarKey: null,
  },
  passenger: { id: 'u2', name: 'Pía Ruiz', avatarKey: null },
  myRole: 'driver',
  lastMessage: null,
  unreadCount: 0,
  isOpen: true,
};

function message(id: string, authorId: string, overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id,
    author: { id: authorId, name: authorId === 'me' ? 'Lucía C.' : 'Pía R.', avatarKey: null },
    authorRole: authorId === 'me' ? 'driver' : 'passenger',
    kind: 'text',
    text: `Mensaje ${id}`,
    quickReply: null,
    createdAt: '2026-11-03T07:05:00.000Z',
    ...overrides,
  };
}

describe('ConversationPage', () => {
  let chat: Record<string, ReturnType<typeof vi.fn>>;
  let showError: ReturnType<typeof vi.fn>;
  let showSuccess: ReturnType<typeof vi.fn>;
  let showInfo: ReturnType<typeof vi.fn>;
  let modalRole: string;
  let modalProps: { action: (reason: string) => Promise<void> } | null;
  let fixture: ComponentFixture<ConversationPage>;
  let page: ConversationPage;

  async function render(conversation: Conversation = CONVERSATION): Promise<HTMLElement> {
    chat['listConversations'].mockResolvedValue([conversation]);
    chat['getConversation'].mockResolvedValue(conversation);
    TestBed.configureTestingModule({
      imports: [ConversationPage],
      providers: [
        provideAppTransloco(),
        provideIonicAngular(),
        { provide: ChatService, useValue: chat },
        { provide: AuthService, useValue: { currentUser: signal({ id: 'me' } as User) } },
        { provide: ToastService, useValue: { showError, showSuccess, showInfo } },
        {
          provide: ModalController,
          useValue: {
            create: vi.fn().mockImplementation(({ componentProps }) => {
              modalProps = componentProps;
              return Promise.resolve({
                present: () => Promise.resolve(),
                onDidDismiss: () => Promise.resolve({ role: modalRole }),
              });
            }),
          },
        },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({ tripId: 't1', passengerId: 'u2' })) },
        },
      ],
    });
    fixture = TestBed.createComponent(ConversationPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
    await page.ionViewWillEnter();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    // jsdom no tiene ResizeObserver (lo usa el difuminado de las respuestas rápidas)
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    showError = vi.fn();
    showSuccess = vi.fn();
    showInfo = vi.fn();
    modalRole = 'confirm';
    modalProps = null;
    chat = {
      listConversations: vi.fn(),
      getConversation: vi.fn().mockImplementation(() => Promise.resolve(CONVERSATION)),
      listMessages: vi
        .fn()
        .mockResolvedValue([message('m1', 'u2'), message('m2', 'me', { readByAll: true })]),
      send: vi
        .fn()
        .mockImplementation((_tripId, input) =>
          Promise.resolve(message('m3', 'me', { ...input, kind: 'text' })),
        ),
      markRead: vi.fn().mockResolvedValue(undefined),
      reportChat: vi.fn().mockResolvedValue(undefined),
      listContacts: vi.fn().mockResolvedValue([]),
    };
  });

  afterEach(() => {
    fixture?.destroy();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows the messages, mine on the right, and marks the conversation as read', async () => {
    const root = await render();

    const places = root.querySelectorAll('.conversation__place-name');
    expect([...places].map((place) => place.textContent?.trim())).toEqual([
      'Roquetas de Mar',
      'Campus UAL',
    ]);
    expect(root.textContent).toContain('Con Pía Ruiz');
    expect(root.querySelector('.conversation__trip-status')?.textContent).toContain('Confirmado');
    // Un separador por día, como en las apps de mensajería
    expect(root.querySelectorAll('.conversation__day')).toHaveLength(1);
    const bubbles = root.querySelectorAll('.bubble');
    expect(bubbles).toHaveLength(2);
    expect(bubbles[0].classList).not.toContain('bubble--mine');
    expect(bubbles[0].textContent).toContain('Pía R.');
    expect(bubbles[1].classList).toContain('bubble--mine');
    expect(bubbles[1].querySelector('.bubble__author')).toBeNull();
    expect(chat['markRead']).toHaveBeenCalledWith(REF);
  });

  it('asks for the new messages every 5 s and stops when leaving', async () => {
    await render();
    chat['listMessages'].mockResolvedValue([message('m3', 'u2')]);

    await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS);

    expect(chat['listMessages']).toHaveBeenLastCalledWith(REF, 'm2');
    expect(page.messages().map(({ id }) => id)).toEqual(['m1', 'm2', 'm3']);
    expect(chat['markRead']).toHaveBeenCalledTimes(2);

    page.ionViewDidLeave();
    const calls = chat['listMessages'].mock.calls.length;
    await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS * 2);
    expect(chat['listMessages']).toHaveBeenCalledTimes(calls);
  });

  it('does not poll after a failed initial load and starts again after retry', async () => {
    chat['listMessages'].mockRejectedValueOnce(new ApiError(NETWORK_ERROR, 0));
    await render();
    expect(page.hasError()).toBe(true);

    await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS * 2);
    expect(chat['listMessages']).toHaveBeenCalledTimes(1);

    await page.handleRetry();
    expect(page.hasError()).toBe(false);
    await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS);

    expect(chat['listMessages']).toHaveBeenLastCalledWith(REF, 'm2');
  });

  it('pauses polling in the background and checks for messages on return', async () => {
    await render();
    const hiddenDescriptor = Object.getOwnPropertyDescriptor(document, 'hidden');

    try {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS * 2);
      expect(chat['listMessages']).toHaveBeenCalledTimes(1);

      Object.defineProperty(document, 'hidden', { configurable: true, value: false });
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
      expect(chat['listMessages']).toHaveBeenLastCalledWith(REF, 'm2');
      await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS);
      expect(chat['listMessages']).toHaveBeenCalledTimes(3);
    } finally {
      if (hiddenDescriptor) {
        Object.defineProperty(document, 'hidden', hiddenDescriptor);
      }
    }
  });

  it('skips a failed poll and does not repeat the messages it already has', async () => {
    await render();
    chat['listMessages'].mockRejectedValueOnce(new ApiError(NETWORK_ERROR, 0));
    await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS);
    chat['listMessages'].mockResolvedValueOnce([message('m2', 'me')]);
    await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS);

    expect(page.messages()).toHaveLength(2);
  });

  it('shows the double check as soon as everyone reads my message, without re-entering', async () => {
    chat['listMessages'].mockResolvedValueOnce([message('m1', 'u2'), message('m2', 'me')]);
    await render();
    expect(page.messages()[1].readByAll).toBeFalsy();

    chat['listMessages']
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([message('m1', 'u2'), message('m2', 'me', { readByAll: true })]);
    await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS);

    expect(chat['listMessages']).toHaveBeenLastCalledWith(REF);
    expect(page.messages()[1].readByAll).toBe(true);
  });

  it('sends with Enter and leaves Shift+Enter for a new line', async () => {
    await render();
    page.handleDraft('Llego en 5');
    const shiftEnter = new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true });
    page.handleEnter(shiftEnter);
    expect(chat['send']).not.toHaveBeenCalled();

    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    page.handleEnter(enter);
    await vi.advanceTimersByTimeAsync(0);

    expect(enter.defaultPrevented).toBe(true);
    expect(chat['send']).toHaveBeenCalledWith(REF, { text: 'Llego en 5' });
  });

  it('adds a line break with Alt+Enter or Ctrl+Enter, without sending', async () => {
    const root = await render();
    const textarea = document.createElement('textarea');
    root.appendChild(textarea);
    textarea.value = 'Llego';
    textarea.setSelectionRange(5, 5);
    const onInput = vi.fn();
    textarea.addEventListener('input', onInput);

    textarea.addEventListener('keydown', (event) => page.handleLineBreak(event));

    const altEnter = new KeyboardEvent('keydown', { key: 'Enter', altKey: true, cancelable: true });
    textarea.dispatchEvent(altEnter);
    page.handleEnter(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true }));
    await vi.advanceTimersByTimeAsync(0);

    expect(altEnter.defaultPrevented).toBe(true);
    expect(textarea.value).toBe('Llego\n');
    expect(onInput).toHaveBeenCalled();
    expect(chat['send']).not.toHaveBeenCalled();
  });

  it('shows the character counter only near the limit', async () => {
    const root = await render();
    page.handleDraft('a'.repeat(399));
    fixture.detectChanges();
    expect(root.querySelector('.conversation-footer__counter')).toBeNull();

    page.handleDraft('a'.repeat(400));
    fixture.detectChanges();
    expect(root.querySelector('.conversation-footer__counter')?.textContent?.trim()).toBe(
      '400 / 500',
    );
  });

  it('hides the quick replies while typing and shows them again when the box is empty', async () => {
    const root = await render();
    expect(root.querySelectorAll('.quick-reply').length).toBeGreaterThan(0);

    page.handleDraft('Hola');
    fixture.detectChanges();
    expect(root.querySelector('.quick-reply')).toBeNull();

    page.handleDraft('');
    fixture.detectChanges();
    expect(root.querySelectorAll('.quick-reply').length).toBeGreaterThan(0);
  });

  it('keeps the quick replies large and visible for the driver on a trip, even while typing', async () => {
    const root = await render({
      ...CONVERSATION,
      trip: { ...CONVERSATION.trip, status: 'in_progress' },
    });
    page.handleDraft('Hola');
    fixture.detectChanges();

    const buttons = root.querySelectorAll('.quick-reply');
    expect(buttons).toHaveLength(7);
    expect(buttons[0].classList).toContain('quick-reply--large');
  });

  it('only clears its own heading from the fixed strip when it leaves', async () => {
    await render();
    const heading = TestBed.inject(HeadingContentService);
    const other = {} as TemplateRef<unknown>;
    heading.show(other);

    page.ionViewDidLeave();

    expect(heading.content()).toBe(other);
    heading.clear();
  });

  it('sends a text, trimmed, and clears the box', async () => {
    await render();
    expect(page.canSendText()).toBe(false);

    page.handleDraft('  Te espero en el portal  ');
    expect(page.canSendText()).toBe(true);
    await page.handleSendText();

    expect(chat['send']).toHaveBeenCalledWith(REF, { text: 'Te espero en el portal' });
    expect(page.draft()).toBe('');
    expect(page.messages().at(-1)?.id).toBe('m3');
  });

  it('sends a quick reply with one tap', async () => {
    const root = await render();

    const buttons = root.querySelectorAll<HTMLButtonElement>('.quick-reply');
    expect([...buttons].map((button) => button.textContent?.trim())).toEqual([
      'Estoy en camino',
      'Llego 5 min tarde',
      'Ya estoy en el punto',
      'Te espero 2 min más',
      '¿Dónde estás?',
    ]);
    buttons[1].click();
    await vi.advanceTimersByTimeAsync(0);

    expect(chat['send']).toHaveBeenCalledWith(REF, { quickReply: 'running_late' });
  });

  it('keeps the draft and says so when sending fails', async () => {
    chat['send'].mockRejectedValue(new Error('offline'));
    await render();
    page.handleDraft('Hola');

    await page.handleSendText();

    expect(showError).toHaveBeenCalled();
    expect(page.draft()).toBe('Hola');
    expect(page.isSending()).toBe(false);
  });

  it('lets the driver write while the trip is in progress, suggesting quick replies', async () => {
    const root = await render({
      ...CONVERSATION,
      trip: { ...CONVERSATION.trip, status: 'in_progress' },
    });

    // Puede estar parado: escribe, pero se le recuerdan las respuestas rápidas
    expect(root.textContent).toContain('Si vas conduciendo, mejor una respuesta rápida.');
    expect(root.querySelector('ion-textarea')).not.toBeNull();
    expect(root.querySelectorAll('.quick-reply')).toHaveLength(7);
  });

  it('offers the quick replies of the passenger to a passenger', async () => {
    const root = await render({ ...CONVERSATION, myRole: 'passenger' });
    const texts = [...root.querySelectorAll('.quick-reply')].map((button) =>
      button.textContent?.trim(),
    );

    expect(texts).toContain('Ya voy para allá');
    expect(texts).not.toContain('Estoy en camino');
  });

  it('closes the box when sending finds the chat already closed', async () => {
    chat['send'].mockRejectedValue(new ApiError('CHAT_CLOSED', 409));
    const root = await render();
    page.handleDraft('Hola');

    await page.handleSendText();
    fixture.detectChanges();

    expect(showError).toHaveBeenCalled();
    expect(page.canWrite()).toBe(false);
    expect(root.querySelector('ion-textarea')).toBeNull();
  });

  it('notices that the trip has finished while the conversation is open', async () => {
    await render();
    chat['listMessages'].mockResolvedValue([]);
    chat['getConversation'].mockResolvedValue({
      ...CONVERSATION,
      trip: { ...CONVERSATION.trip, status: 'finished' },
      isOpen: false,
    });

    // Se mira cada 30 s (una de cada seis vueltas), no en cada una
    await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS * 5);
    expect(page.canWrite()).toBe(true);
    await vi.advanceTimersByTimeAsync(CHAT_POLL_INTERVAL_MS);

    expect(page.canWrite()).toBe(false);
  });

  it('only lets a closed conversation be read', async () => {
    const root = await render({ ...CONVERSATION, isOpen: false });

    expect(root.textContent).toContain('La conversación está cerrada');
    expect(root.querySelector('.quick-reply')).toBeNull();
    expect(root.querySelector('ion-textarea')).toBeNull();
    expect(root.querySelectorAll('.bubble')).toHaveLength(2);
  });

  it('keeps the call button greyed out, the heading and the report button when the trip has finished', async () => {
    const finishedTrip = {
      ...CONVERSATION,
      trip: { ...CONVERSATION.trip, status: 'finished' as const },
      isOpen: false,
    };
    const root = await render(finishedTrip);

    const call = root.querySelector('.conversation__call');
    expect(call?.classList).toContain('conversation__call--unavailable');
    expect(root.querySelector('.conversation__options')).not.toBeNull();
    const places = root.querySelectorAll('.conversation__place-name');
    expect([...places].map((place) => place.textContent?.trim())).toEqual([
      'Roquetas de Mar',
      'Campus UAL',
    ]);
  });

  it('opens options popover with report option and reports the chat with a reason', async () => {
    const root = await render();
    expect(root.querySelector('.conversation__options')).not.toBeNull();
    expect(root.querySelector('.bubble__report')).toBeNull();

    expect(page.isOptionsOpen()).toBe(false);
    const optionsBtn = root.querySelector<HTMLButtonElement>('.conversation__options');
    optionsBtn?.click();
    expect(page.isOptionsOpen()).toBe(true);
    expect(page.optionsEvent).not.toBeNull();

    const mockEvent = new CustomEvent('click');
    page.handleOpenOptions(mockEvent);
    expect(page.optionsEvent).toBe(mockEvent);

    const reportPromise = page.handleReport();
    await modalProps?.action('Me ha insultado');
    await reportPromise;

    expect(page.isOptionsOpen()).toBe(false);
    expect(chat['reportChat']).toHaveBeenCalledWith(REF, 'Me ha insultado');
    expect(showSuccess).toHaveBeenCalledWith('Chat denunciado. Lo revisaremos.');
  });

  it('reports nothing when the report is cancelled', async () => {
    await render();
    modalRole = 'cancel';

    await page.handleReport();

    expect(showSuccess).not.toHaveBeenCalled();
  });

  it('offers to retry when the conversation cannot be loaded', async () => {
    chat['listMessages'].mockRejectedValueOnce(new ApiError(NETWORK_ERROR, 0));
    const root = await render();
    expect(root.textContent).toContain('No hemos podido cargar la conversación');

    await page.handleRetry();
    fixture.detectChanges();

    expect(root.querySelectorAll('.bubble')).toHaveLength(2);
  });

  it('calls the other person of the conversation', async () => {
    chat['listContacts'].mockResolvedValue([
      { id: 'u2', name: 'Pía Ruiz', phone: '+34600333444', role: 'passenger' },
    ]);
    const root = await render();
    const openPhone = vi.spyOn(page, 'openPhone').mockImplementation(() => undefined);
    await vi.waitFor(() => expect(page.canCall()).toBe(true));
    fixture.detectChanges();

    const call = root.querySelector('.conversation__call');
    expect(call?.classList).not.toContain('conversation__call--unavailable');
    expect(page.callLabel()).toBe('Llamar a Pía Ruiz');
    await page.handleCall();
    expect(openPhone).toHaveBeenCalledWith('+34600333444');
    expect(chat['listContacts']).toHaveBeenCalledWith(REF);
  });

  it('shows the former shared chat on top, read only and without checkmarks', async () => {
    chat['listMessages'].mockResolvedValue([
      message('m0', 'me', { isShared: true, createdAt: '2026-11-02T07:05:00.000Z' }),
      message('m1', 'u2'),
    ]);
    const root = await render();

    const shared = root.querySelector('.conversation__shared');
    expect(shared?.textContent).toContain('Chat común anterior (solo lectura)');
    expect(shared?.querySelectorAll('.bubble--shared')).toHaveLength(1);
    expect(shared?.querySelector('.bubble__status')).toBeNull();
    expect(root.querySelectorAll('.bubble')).toHaveLength(2);
    expect(root.textContent).not.toContain('Aún no hay mensajes');
  });

  it('shows the driver to a passenger', async () => {
    const root = await render({ ...CONVERSATION, myRole: 'passenger' });

    expect(root.textContent).toContain('Conduce Lucía Cortés');
    expect(page.partnerAvatarKey()).toBeNull();
  });

  it('disables the call when nobody can be called', async () => {
    const root = await render(CONVERSATION);
    const openPhone = vi.spyOn(page, 'openPhone').mockImplementation(() => undefined);

    const call = root.querySelector<HTMLIonButtonElement>('.conversation__call');
    expect(call?.classList).toContain('conversation__call--unavailable');
    expect(call?.disabled).toBe(true);
    expect(page.callLabel()).toBe('Llamar (no disponible)');
    await page.handleCall();
    expect(openPhone).not.toHaveBeenCalled();
    expect(showInfo).not.toHaveBeenCalled();
  });

  it('puts the trip title in the heading band on the phone, and removes it when leaving', async () => {
    await render();
    const heading = TestBed.inject(HeadingContentService);
    expect(heading.content()).toBeNull();
    expect(fixture.nativeElement.querySelector('.conversation__heading')).not.toBeNull();

    fixture.componentRef.setInput('conversationId', 't1');
    fixture.componentRef.setInput('active', true);
    fixture.componentRef.setInput('inPageHeading', true);
    fixture.detectChanges();
    await vi.waitFor(() => expect(heading.content()).not.toBeNull());
    fixture.detectChanges();
    // Sin repetirlo dentro de la tarjeta
    expect(fixture.nativeElement.querySelector('.conversation__heading')).toBeNull();

    fixture.destroy();
    expect(heading.content()).toBeNull();
  });

  it('shows a skeleton in the heading band while the conversation loads, without the route title', async () => {
    await render();
    const heading = TestBed.inject(HeadingContentService);
    page.conversation.set(null);
    chat['getConversation'].mockReturnValue(new Promise(() => undefined));

    fixture.componentRef.setInput('conversationId', 't2');
    fixture.componentRef.setInput('active', true);
    fixture.componentRef.setInput('inPageHeading', true);
    fixture.detectChanges();

    expect(heading.content()).not.toBeNull();
    expect(page.conversation()).toBeNull();
  });

  it('gives the heading band back to the route title when the conversation fails to load', async () => {
    await render();
    const heading = TestBed.inject(HeadingContentService);
    fixture.componentRef.setInput('conversationId', 't1');
    fixture.componentRef.setInput('active', true);
    fixture.componentRef.setInput('inPageHeading', true);
    fixture.detectChanges();
    await vi.waitFor(() => expect(heading.content()).not.toBeNull());

    page.hasError.set(true);
    fixture.detectChanges();

    expect(heading.content()).toBeNull();
  });

  it('shows checkmark ✓ (Enviado) for own unread message and ✓✓ (Leído) when read by all', async () => {
    chat['listMessages'].mockResolvedValue([
      message('m1', 'me', { text: 'Primer mensaje', readByAll: false }),
      message('m2', 'me', { text: 'Segundo mensaje', readByAll: true }),
      message('m3', 'other', { text: 'Mensaje de otro' }),
    ]);

    const root = await render();

    const bubbles = root.querySelectorAll('.bubble');
    expect(bubbles).toHaveLength(3);

    // Primer mensaje propio: enviado (✓)
    const statusM1 = bubbles[0].querySelector('.bubble__status');
    expect(statusM1).not.toBeNull();
    expect(statusM1?.querySelector('[aria-hidden="true"]')?.textContent?.trim()).toBe('✓');
    expect(statusM1?.querySelector('.visually-hidden')?.textContent).toBe('Enviado');
    expect(statusM1?.classList).not.toContain('bubble__status--read');

    // Segundo mensaje propio: leído (✓✓)
    const statusM2 = bubbles[1].querySelector('.bubble__status');
    expect(statusM2).not.toBeNull();
    expect(statusM2?.querySelector('[aria-hidden="true"]')?.textContent?.trim()).toBe('✓✓');
    expect(statusM2?.querySelector('.visually-hidden')?.textContent).toBe('Leído');
    expect(statusM2?.classList).toContain('bubble__status--read');

    // Mensaje de otro participante: sin indicador de lectura propio
    const statusM3 = bubbles[2].querySelector('.bubble__status');
    expect(statusM3).toBeNull();
  });

  it('clears heading content when leaving view', async () => {
    await render();
    const heading = TestBed.inject(HeadingContentService);
    fixture.componentRef.setInput('conversationId', 't1');
    fixture.componentRef.setInput('active', true);
    fixture.componentRef.setInput('inPageHeading', true);
    fixture.detectChanges();
    await vi.waitFor(() => expect(heading.content()).not.toBeNull());

    page.ionViewDidLeave();
    expect(heading.content()).toBeNull();
  });

  it('keeps the call button disabled when the chat is closed', async () => {
    const root = await render({
      ...CONVERSATION,
      trip: { ...CONVERSATION.trip, status: 'cancelled' },
      isOpen: false,
    });

    const call = root.querySelector<HTMLIonButtonElement>('.conversation__call');
    expect(call?.disabled).toBe(true);
  });

  it('falls back to listConversations if getConversation fails', async () => {
    chat['getConversation'].mockRejectedValueOnce(new ApiError('NOT_FOUND', 404));
    chat['listConversations'].mockResolvedValueOnce([CONVERSATION]);

    await render();
    expect(page.conversation()).toEqual(CONVERSATION);
  });

  it('covers empty/null conversation fallbacks, composing enter, and options without event', async () => {
    await render();

    // Composing enter does not send
    chat['send'].mockClear();
    page.handleDraft('Hola');
    const composingEnter = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true });
    page.handleEnter(composingEnter);
    expect(chat['send']).not.toHaveBeenCalled();

    // Null draft and handleOpenOptions without event
    page.handleDraft(null);
    expect(page.draft()).toBe('');
    await page.handleSendText();
    page.handleOpenOptions();
    expect(page.isOptionsOpen()).toBe(true);

    // Null conversation fallbacks
    page.conversation.set(null);
    expect(page.isDriverOnTrip()).toBe(false);
    expect(page.canWrite()).toBe(false);
    expect(page.originName()).toBe('Origen');
    expect(page.destinationName()).toBe('Destino');
    expect(page.departureTime()).toBe('');
    expect(page.partnerName()).toBe('');
    expect(page.partnerAvatarKey()).toBeNull();
    expect(page.partnerLabel()).toBe('');
    expect(page.statusLabel()).toBe('');
  });
});
