import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController, provideIonicAngular } from '@ionic/angular';
import { provideTestingTransloco } from '../../../../core/i18n/testing-transloco';
import { WelcomeTourModal } from './welcome-tour-modal';

describe('WelcomeTourModal', () => {
  const dismiss = vi.fn().mockResolvedValue(true);
  let fixture: ComponentFixture<WelcomeTourModal>;
  let page: WelcomeTourModal;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function title(): HTMLElement {
    return element().querySelector('h2')!;
  }

  function itemNames(): string[] {
    return [...element().querySelectorAll('.tour__item ion-label .text-body--strong')].map(
      (name) => name.textContent?.trim() ?? '',
    );
  }

  function highlighted(): number {
    return element().querySelectorAll('.tour__slot--on').length;
  }

  function buttons(): string[] {
    return [...element().querySelectorAll('.tour__actions ion-button')].map(
      (button) => button.textContent?.trim() ?? '',
    );
  }

  function swipe(fromX: number, toX: number): void {
    page.handleSwipeStart({ clientX: fromX } as PointerEvent);
    page.handleSwipeEnd({ clientX: toX } as PointerEvent);
    fixture.detectChanges();
  }

  beforeEach(() => {
    // Una ventana que otro spec dejó abierta atraparía el foco (Ionic)
    document.querySelectorAll('ion-popover, ion-modal').forEach((overlay) => overlay.remove());
    dismiss.mockClear();
    TestBed.configureTestingModule({
      imports: [WelcomeTourModal],
      providers: [
        provideIonicAngular(),
        provideTestingTransloco(),
        { provide: ModalController, useValue: { dismiss } },
      ],
    });
    fixture = TestBed.createComponent(WelcomeTourModal);
    page = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('starts with the navigation: step 1 of 3, Skip and only Next', () => {
    expect(element().querySelector('.tour__top')?.textContent).toContain('Paso 1 de 3');
    expect(element().querySelector('.tour__skip')?.textContent?.trim()).toBe('Omitir');
    expect(title().textContent?.trim()).toBe('Viajar al campus, a un toque');
    expect(itemNames()).toEqual(['Buscar', 'Publicar', 'En curso', 'Tus viajes']);
    expect(highlighted()).toBe(4);
    expect(buttons()).toEqual(['Siguiente']);
    expect(element().querySelectorAll('.permissions__dot')).toHaveLength(3);
    expect(element().querySelector('.tour__screen')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('goes forward with Back available, and moves the focus to the title', async () => {
    await page.handleNext();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(title().textContent?.trim()).toBe('Siempre al tanto');
    expect(itemNames()).toEqual(['Notificaciones', 'Mensajes']);
    expect(highlighted()).toBe(2);
    expect(buttons()).toEqual(['Atrás', 'Siguiente']);
    expect(document.activeElement).toBe(title());

    page.handleBack();
    fixture.detectChanges();
    expect(title().textContent?.trim()).toBe('Viajar al campus, a un toque');
  });

  it('ends with the account and help, and closes with Got it', async () => {
    await page.handleNext();
    await page.handleNext();
    fixture.detectChanges();

    expect(title().textContent?.trim()).toBe('Tu cuenta y la ayuda');
    expect(itemNames()).toEqual(['Mi perfil', 'Ayuda']);
    expect(buttons()).toEqual(['Atrás', 'Entendido']);
    expect(dismiss).not.toHaveBeenCalled();

    await page.handleNext();
    expect(dismiss).toHaveBeenCalledWith(null, 'done');
  });

  it('closes with Skip', async () => {
    await page.handleSkip();

    expect(dismiss).toHaveBeenCalledWith(null, 'skip');
  });

  it('changes step by swiping, without closing at the ends', () => {
    swipe(200, 100);
    expect(page.stepIndex()).toBe(1);
    swipe(100, 200);
    expect(page.stepIndex()).toBe(0);
    // Hacia atrás en el primero, o un toque corto: no cambia
    swipe(100, 200);
    swipe(100, 120);
    expect(page.stepIndex()).toBe(0);
    swipe(200, 100);
    swipe(200, 100);
    swipe(200, 100);
    expect(page.stepIndex()).toBe(2);
    expect(dismiss).not.toHaveBeenCalled();
    // Sin haber empezado a deslizar, no hace nada
    page.handleSwipeEnd({ clientX: 0 } as PointerEvent);
    expect(page.stepIndex()).toBe(2);
  });
});
