import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { StepIndicator } from './step-indicator';
import { loseFocus } from '../../../utils/lost-focus.testing';

const STEPS = ['Trayecto', 'Vehículo', 'Revisión', 'Publicado'];

describe('StepIndicator', () => {
  let fixture: ComponentFixture<StepIndicator>;

  beforeEach(() => {
    // Una ventana que otro spec dejó abierta atraparía el foco (Ionic)
    document.querySelectorAll('ion-popover, ion-modal').forEach((overlay) => overlay.remove());
  });

  function render(current: number, isComplete = false): HTMLElement {
    TestBed.configureTestingModule({
      imports: [StepIndicator],
      providers: [provideIonicAngular()],
    });
    fixture = TestBed.createComponent(StepIndicator);
    fixture.componentRef.setInput('steps', STEPS);
    fixture.componentRef.setInput('current', current);
    fixture.componentRef.setInput('isComplete', isComplete);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('marks the current step and lets go back only to the done ones', () => {
    const root = render(3);
    const selected: number[] = [];
    fixture.componentInstance.selected.subscribe((step) => selected.push(step));

    expect(root.querySelector('[aria-current="step"]')?.textContent).toContain('Revisión');
    const buttons = root.querySelectorAll<HTMLButtonElement>('button.steps__button');
    expect(Array.from(buttons, (button) => button.textContent?.trim())).toEqual([
      'Trayecto',
      'Vehículo',
    ]);

    buttons[1].click();

    expect(selected).toEqual([2]);
  });

  it('shows every step done and none to go back to once complete', () => {
    const root = render(4, true);

    expect(root.querySelectorAll('.steps__item--done')).toHaveLength(4);
    expect(root.querySelector('button')).toBeNull();
  });

  // WCAG 2.4.3: el botón que cambió de paso desaparece y el foco se pierde
  it('moves the lost focus to the new current step', async () => {
    const root = render(1);
    document.body.append(root);
    (document.activeElement as HTMLElement | null)?.blur();

    fixture.componentRef.setInput('current', 2);
    await fixture.whenStable();

    const current = root.querySelector<HTMLElement>('[aria-current="step"]');
    expect(document.activeElement).toBe(current);
    expect(current?.textContent).toContain('Vehículo');
    root.remove();
  });

  // «Empezar de nuevo» desde el primer paso: el paso no cambia
  it('moves the lost focus to the current step when asked', async () => {
    const root = render(1);
    document.body.append(root);
    loseFocus();

    fixture.componentInstance.focusCurrentIfLost();
    await fixture.whenStable();

    expect(document.activeElement).toBe(root.querySelector('[aria-current="step"]'));
    root.remove();
  });

  it('leaves the focus where it is if a control still has it', async () => {
    const root = render(1);
    document.body.append(root);
    const field = document.createElement('input');
    document.body.append(field);
    field.focus();

    fixture.componentRef.setInput('current', 2);
    await fixture.whenStable();

    expect(document.activeElement).toBe(field);
    root.remove();
    field.remove();
  });
});
