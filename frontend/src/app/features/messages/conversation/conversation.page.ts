import {
  translate,
  TRANSLOCO_TRANSPILER,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import {
  IonButton,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonPopover,
  IonSkeletonText,
  IonSpinner,
  IonTextarea,
  ModalController,
} from '@ionic/angular';
import {
  alertCircleOutline,
  arrowForwardOutline,
  callOutline,
  ellipsisVertical,
  locationOutline,
  lockClosedOutline,
  paperPlane,
  radioButtonOnOutline,
} from 'ionicons/icons';
import { map } from 'rxjs';
import { ApiError, rethrowUnlessApiError } from '../../../core/models/api-error.model';
import {
  ChatContact,
  ChatMessage,
  ChatMessageInput,
  Conversation,
  ConversationRef,
  QuickReply,
} from '../../../core/models/chat.model';
import { AuthService } from '../../../core/services/auth/auth.service';
import {
  ChatService,
  conversationIdOf,
  isSameConversation,
  parseConversationId,
} from '../../../core/services/chat/chat.service';
import { TripCallService } from '../../../core/services/trips/trip-call.service';
import { ToastService } from '../../../core/services/ui/toast.service';
import { ScrollEdges } from '../../../shared/directives/scroll-edges.directive';
import { HeadingContentService } from '../../../core/services/ui/heading-content.service';
import { confirmWithReason } from '../../../shared/components/modals/reason-confirm-modal/reason-confirm-modal';
import { getErrorMessage } from '../../../shared/utils/error-message.util';
import { tripStatusLabel } from '../../../shared/utils/trip-status.util';
import { formatTime } from '../../matching/trip-results';
import {
  groupMessagesByDay,
  messageText,
  messageTime,
  quickRepliesForMoment,
  quickReplyText,
} from '../chat-texts';
import { ConversationAvatar } from '../conversation-avatar/conversation-avatar';
import { localizedComputed } from '../../../core/i18n/localized-computed';

// Cada cuánto se piden los mensajes nuevos con la conversación a la vista
export const CHAT_POLL_INTERVAL_MS = 5_000;
// Cada cuántas vueltas se mira si el chat sigue abierto (cada 30 s)
const STATUS_CHECK_EVERY = 6;
const CHAT_CLOSED = 'CHAT_CLOSED';
export const MAX_MESSAGE_LENGTH = 500;

// Una conversación directa del chat de un viaje (el conductor con un
// pasajero): los mensajes (los míos a la derecha), arriba los del chat común
// anterior (solo lectura), las respuestas rápidas y la caja de texto. Con la conversación a la vista,
// pide los nuevos cada 5 s y la marca como leída. Con el viaje en curso, el
// conductor solo ve las respuestas rápidas (seguridad vial); cerrada, solo se
// lee
@Component({
  selector: 'app-conversation',
  imports: [
    IonButton,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonPopover,
    IonSkeletonText,
    IonSpinner,
    IonTextarea,
    NgTemplateOutlet,
    ConversationAvatar,
    ScrollEdges,
    TranslocoPipe,
  ],
  templateUrl: './conversation.page.html',
  styleUrl: './conversation.page.scss',
})
export class ConversationPage {
  private readonly chat = inject(ChatService);
  private readonly tripCall = inject(TripCallService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly modalController = inject(ModalController);
  private readonly transpiler = inject(TRANSLOCO_TRANSPILER, { optional: true });
  private readonly transloco = this.transpiler
    ? inject(TranslocoService, { optional: true })
    : null;

  private readonly routeConversationId = toSignal(
    inject(ActivatedRoute).paramMap.pipe(
      map((params) =>
        conversationIdOf({
          tripId: params.get('tripId') ?? '',
          passengerId: params.get('passengerId'),
        }),
      ),
    ),
    { initialValue: '' },
  );
  // «viaje:pasajero» o, la del pasajero con el conductor, solo el viaje
  readonly conversationId = input<string | null>(null);
  readonly active = input(false);
  // En el móvil, el título del viaje va en la franja del título y no en la tarjeta
  readonly inPageHeading = input(false);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private isActive = false;
  private pollInFlight = false;
  private pollCount = 0;
  private readonly scrollContainer = viewChild<ElementRef<HTMLDivElement>>('scrollContainer');
  private readonly headingTitle = viewChild.required<TemplateRef<unknown>>('headingTitle');
  private readonly headingContent = inject(HeadingContentService);
  private readonly handleVisibilityChange = (): void => {
    if (!this.isActive) return;
    if (document.hidden) {
      this.stopPolling();
      return;
    }
    if (this.conversation() && !this.hasError()) {
      this.stopPolling();
      void this.fetchNew().finally(() => this.schedulePolling());
    }
  };

  readonly conversation = signal<Conversation | null>(null);
  readonly messages = signal<ChatMessage[]>([]);
  // A quién puedo llamar (vacío: sin botón de llamar)
  readonly contacts = signal<ChatContact[]>([]);
  readonly isLoading = signal(true);
  readonly hasError = signal(false);
  readonly isSending = signal(false);
  readonly draft = signal('');
  readonly isOptionsOpen = signal(false);
  optionsEvent: Event | null = null;
  private currentConversationId = '';
  private loadVersion = 0;

  // El conductor con el viaje en marcha: se le recuerda que mejor respuestas
  // rápidas (puede escribir: estará parado)
  readonly isDriverOnTrip = computed(() => {
    const conversation = this.conversation();
    return conversation?.myRole === 'driver' && conversation.trip.status === 'in_progress';
  });
  // Con un separador por día («Hoy», «Ayer», «3 nov»): los de la conversación
  // y, aparte, los del chat común anterior (solo lectura)
  readonly messageGroups = localizedComputed(() =>
    groupMessagesByDay(this.messages().filter(({ isShared }) => !isShared)),
  );
  readonly sharedGroups = localizedComputed(() =>
    groupMessagesByDay(this.messages().filter(({ isShared }) => isShared)),
  );
  readonly canWrite = computed(() => this.conversation()?.isOpen ?? false);
  readonly canSendText = computed(() => {
    const length = this.draft().trim().length;
    return length > 0 && length <= MAX_MESSAGE_LENGTH && !this.isSending();
  });

  protected readonly quickReplies = computed(() => {
    const conversation = this.conversation();
    return conversation ? quickRepliesForMoment(conversation.trip, conversation.myRole) : [];
  });
  protected readonly quickReplyText = quickReplyText;
  protected readonly maxLength = MAX_MESSAGE_LENGTH;
  // El contador aparece a partir de aquí (el 80 % del máximo)
  protected readonly counterFrom = Math.floor(MAX_MESSAGE_LENGTH * 0.8);
  protected readonly sendIcon = paperPlane;
  protected readonly reportIcon = alertCircleOutline;
  protected readonly optionsIcon = ellipsisVertical;
  protected readonly optionsLabel = localizedComputed(() =>
    translate('screens.conversation.masOpciones'),
  );
  protected readonly callIcon = callOutline;
  protected readonly originIcon = radioButtonOnOutline;
  protected readonly destinationIcon = locationOutline;
  protected readonly arrowIcon = arrowForwardOutline;
  protected readonly closedIcon = lockClosedOutline;
  protected readonly errorIcon = alertCircleOutline;
  protected readonly text = messageText;
  protected readonly time = messageTime;

  constructor() {
    const destroyRef = inject(DestroyRef);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    effect(() => {
      const conversationId = this.conversationId();
      const isActive = this.active();
      if (!conversationId) return;
      this.isActive = isActive;
      this.stopPolling();
      if (!isActive) return;
      void this.load(conversationId).finally(() => this.schedulePolling());
    });
    // El título en la franja del título: con el chat a la vista en el móvil,
    // desde que se entra (con un esqueleto mientras carga). Si falla la carga,
    // vuelve el título de la ruta
    effect(() => {
      const template = this.headingTitle();
      if (this.inPageHeading() && this.active() && !this.hasError()) {
        this.headingContent.show(template);
      } else {
        this.headingContent.clear(template);
      }
    });
    destroyRef.onDestroy(() => {
      this.headingContent.clear(this.headingTitle());
      this.isActive = false;
      this.stopPolling();
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    });
  }

  // Al entrar: carga el chat; solo inicia el polling si quedó disponible
  async ionViewWillEnter(): Promise<void> {
    this.isActive = true;
    this.stopPolling();
    await this.load(this.currentId());
    this.schedulePolling();
  }

  ionViewDidLeave(): void {
    this.isActive = false;
    this.stopPolling();
    this.headingContent.clear(this.headingTitle());
  }

  isMine(message: ChatMessage): boolean {
    return message.author.id === this.auth.currentUser()?.id;
  }

  // El ✓ o ✓✓ solo en los míos de la conversación (los del chat común
  // anterior no lo llevan)
  hasReceipt(message: ChatMessage): boolean {
    return this.isMine(message) && !message.isShared;
  }

  statusAriaLabel(message: ChatMessage): string {
    if (message.readByAll) {
      return this.transloco ? this.transloco.translate('common.chatReceipt.read') : 'Leído';
    }
    return this.transloco ? this.transloco.translate('common.chatReceipt.sent') : 'Enviado';
  }

  originName(): string {
    return this.conversation()?.trip.originName ?? translate('labels.forms.origin');
  }

  destinationName(): string {
    return this.conversation()?.trip.destinationName ?? translate('labels.forms.destination');
  }

  departureTime(): string {
    const departureAt = this.conversation()?.trip.departureAt;
    return departureAt ? formatTime(departureAt) : '';
  }

  // Con quién hablo: el pasajero (soy el conductor) o el conductor
  partnerName(): string {
    const conversation = this.conversation();
    if (!conversation) return '';
    return conversation.myRole === 'driver'
      ? conversation.passenger.name
      : conversation.trip.driverName;
  }

  partnerAvatarKey(): string | null {
    const conversation = this.conversation();
    if (!conversation) return null;
    return conversation.myRole === 'driver'
      ? conversation.passenger.avatarKey
      : conversation.trip.driverAvatarKey;
  }

  // «Conduce Lucía» o, al conductor, «Con Pía»
  partnerLabel(): string {
    const name = this.partnerName();
    if (!name) return '';
    return translate(
      this.conversation()?.myRole === 'driver'
        ? 'screens.conversation.with'
        : 'screens.passengerTripCard.drives',
      { name },
    );
  }

  // El estado del viaje, como etiqueta junto al título
  statusLabel(): string {
    const status = this.conversation()?.trip.status;
    return status ? tripStatusLabel(status) : '';
  }

  // Hay a quién llamar: viaje confirmado o en curso y teléfono verificado
  canCall(): boolean {
    return this.contacts().length > 0;
  }

  // «Llamar a Lucía»: la otra persona de la conversación
  callLabel(): string {
    const [contact] = this.contacts();
    return contact
      ? translate('common.tripCall.callTo', { name: contact.name })
      : translate('common.tripCall.unavailable');
  }

  // Abre el teléfono de la otra persona. Sin él, el botón está deshabilitado
  handleCall(): void {
    const [contact] = this.contacts();
    if (contact) this.openPhone(contact.phone);
  }

  // Menú de opciones del chat: tres puntos al lado del teléfono
  handleOpenOptions(event?: Event): void {
    if (event) {
      this.optionsEvent = event;
    }
    this.isOptionsOpen.set(true);
  }

  handleDraft(value: string | null | undefined): void {
    this.draft.set(value ?? '');
  }

  // Enter envía (y no mientras se compone una palabra con el teclado, p. ej.
  // con acentos). Angular solo llama aquí con Enter sin modificadores: el
  // salto de Mayús+Enter lo pone el navegador, y Alt y Ctrl van a
  // handleLineBreak
  handleEnter(event: Event): void {
    const key = event as KeyboardEvent;
    if (key.shiftKey || key.altKey || key.ctrlKey || key.metaKey || key.isComposing) {
      return;
    }
    event.preventDefault();
    void this.handleSendText();
  }

  // Alt+Enter y Ctrl+Enter: un salto de línea, como Mayús+Enter (el navegador
  // no lo pone solo con esas teclas)
  handleLineBreak(event: Event): void {
    event.preventDefault();
    insertLineBreak(event.target);
  }

  async handleSendText(): Promise<void> {
    if (!this.canSendText()) {
      return;
    }
    if (await this.sendMessage({ text: this.draft().trim() })) {
      this.draft.set('');
    }
  }

  async handleQuickReply(quickReply: QuickReply): Promise<void> {
    await this.sendMessage({ quickReply });
  }

  // Denunciar el chat con su motivo: lo revisa el administrador con una copia
  // de la conversación. Se puede volver a denunciar (llegan mensajes nuevos)
  async handleReport(): Promise<void> {
    this.isOptionsOpen.set(false);
    const reported = await confirmWithReason(this.modalController, {
      header: translate('screens.conversation.denunciarEstaConversacion'),
      message: translate('screens.conversation.revisaraEquipoCarpoolingUal'),
      confirmText: 'Denunciar',
      action: (reason) => this.chat.reportChat(this.ref(), reason),
    });
    if (reported) {
      void this.toast.showSuccess(translate('screens.conversation.reported'));
    }
  }

  async handleRetry(): Promise<void> {
    this.stopPolling();
    await this.load(this.currentId());
    this.schedulePolling();
  }

  private currentId(): string {
    return this.conversationId() ?? this.routeConversationId();
  }

  private ref(): ConversationRef {
    return parseConversationId(this.currentId());
  }

  private async load(conversationId: string): Promise<void> {
    const ref = parseConversationId(conversationId);
    if (!ref.tripId) return;
    const version = ++this.loadVersion;
    if (conversationId !== this.currentConversationId) {
      this.currentConversationId = conversationId;
      this.conversation.set(null);
      this.messages.set([]);
      this.contacts.set([]);
    }
    this.isLoading.set(true);
    this.hasError.set(false);
    try {
      const [conversation, messages] = await Promise.all([
        this.chat.getConversation(ref).catch(async (error: unknown) => {
          rethrowUnlessApiError(error);
          const conversations = await this.chat.listConversations();
          return conversations.find((item) => isSameConversation(item, ref)) ?? null;
        }),
        this.chat.listMessages(ref),
      ]);
      if (version !== this.loadVersion) return;
      this.conversation.set(conversation);
      this.messages.set(messages);
      void this.loadContacts(ref, version);
      this.scrollToBottom();
      await this.markRead(ref);
    } catch (error) {
      if (version === this.loadVersion) this.hasError.set(true);
      rethrowUnlessApiError(error);
    } finally {
      if (version === this.loadVersion) this.isLoading.set(false);
    }
  }

  // Los posteriores al último que ya se tiene. Si falla (sin señal), se
  // intenta en la siguiente vuelta
  private async fetchNew(): Promise<void> {
    if (!this.isActive || document.hidden || this.pollInFlight) return;
    this.pollInFlight = true;
    const last = this.messages().at(-1);
    try {
      const ref = this.ref();
      const newer = await this.chat.listMessages(ref, last?.id);
      if (newer.length > 0) {
        this.appendMessages(newer);
        await this.markRead(ref);
      }
      await this.refreshReceipts(ref);
      await this.refreshIsOpen(ref);
    } catch (error) {
      // Siguiente vuelta
      rethrowUnlessApiError(error);
    } finally {
      this.pollInFlight = false;
    }
  }

  private async sendMessage(input: ChatMessageInput): Promise<boolean> {
    if (this.isSending()) {
      return false;
    }
    this.isSending.set(true);
    try {
      const sent = await this.chat.send(this.ref(), input);
      this.appendMessages([sent]);
      return true;
    } catch (error) {
      const apiError = ApiError.fromHttpError(error);
      if (apiError.code === CHAT_CLOSED) {
        // El viaje terminó o se canceló con la conversación abierta: se
        // cierra la caja de texto y queda el aviso de solo lectura
        this.markClosed();
      }
      void this.toast.showError(getErrorMessage(apiError));
      return false;
    } finally {
      this.isSending.set(false);
    }
  }

  // Sin repetir los que ya están (el envío y la consulta pueden cruzarse)
  // El ✓✓ de mis mensajes: si la otra persona aún no ha leído alguno, se
  // vuelve a mirar en cada vuelta (sin esto solo se veía al volver a entrar)
  private async refreshReceipts(ref: ConversationRef): Promise<void> {
    if (!this.messages().some((message) => this.hasReceipt(message) && !message.readByAll)) {
      return;
    }
    const current = await this.chat.listMessages(ref);
    const read = new Set(current.filter(({ readByAll }) => readByAll).map(({ id }) => id));
    this.messages.update((messages) =>
      messages.map((message) =>
        !message.readByAll && read.has(message.id) ? { ...message, readByAll: true } : message,
      ),
    );
  }

  private appendMessages(newer: ChatMessage[]): void {
    this.messages.update((messages) => {
      const ids = new Set(messages.map(({ id }) => id));
      return [...messages, ...newer.filter(({ id }) => !ids.has(id))];
    });
    this.scrollToBottom();
  }

  // Al último mensaje, cuando ya está pintado
  private scrollToBottom(): void {
    setTimeout(() => {
      const element = this.scrollContainer()?.nativeElement;
      if (element) element.scrollTop = element.scrollHeight;
    });
  }

  // Abre la app de teléfono del dispositivo con el número
  openPhone(phone: string): void {
    this.tripCall.openPhone(phone);
  }

  // Sin contactos (o si falla), el botón de llamar queda deshabilitado
  private async loadContacts(ref: ConversationRef, version: number): Promise<void> {
    const contacts = await this.tripCall.loadContacts(ref.tripId, ref.passengerId);
    if (version === this.loadVersion) this.contacts.set(contacts);
  }

  // Si sigue admitiendo mensajes: el viaje puede terminar con la conversación
  // a la vista (en escritorio, Mensajes la deja abierta al lado de la lista).
  // Se mira una vuelta de cada STATUS_CHECK_EVERY, y solo mientras está abierta
  private async refreshIsOpen(ref: ConversationRef): Promise<void> {
    this.pollCount += 1;
    if (!this.canWrite() || this.pollCount % STATUS_CHECK_EVERY !== 0) return;
    const conversation = await this.chat.getConversation(ref);
    if (isSameConversation(conversation, this.ref())) {
      this.conversation.set(conversation);
    }
  }

  private markClosed(): void {
    const conversation = this.conversation();
    if (conversation) {
      this.conversation.set({ ...conversation, isOpen: false });
    }
  }

  private async markRead(ref: ConversationRef): Promise<void> {
    await this.chat.markRead(ref).catch(rethrowUnlessApiError);
  }

  private stopPolling(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private schedulePolling(): void {
    this.stopPolling();
    if (!this.isActive || document.hidden || this.hasError() || this.conversation() === null) {
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.fetchNew().finally(() => this.schedulePolling());
    }, CHAT_POLL_INTERVAL_MS);
  }
}

// Un salto de línea donde está el cursor (sustituye lo seleccionado). Avisa
// como si se hubiera escrito, para que Ionic actualice el borrador (ionInput)
// y el campo crezca
function insertLineBreak(target: EventTarget | null): void {
  if (!(target instanceof HTMLTextAreaElement)) {
    return;
  }
  target.setRangeText('\n', target.selectionStart, target.selectionEnd, 'end');
  target.dispatchEvent(new Event('input', { bubbles: true }));
}
