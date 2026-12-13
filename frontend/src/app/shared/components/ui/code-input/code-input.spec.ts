import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { provideIonicAngular } from '@ionic/angular';
import { MockInstance, vi } from 'vitest';
import { CodeInput } from './code-input';

// Un formulario cualquiera que usa el campo, como las pantallas
@Component({
  imports: [ReactiveFormsModule, CodeInput],
  template: `
    <span id="code-label">Código</span>
    <app-code-input
      [formControl]="code"
      labelledBy="code-label"
      (completed)="completions = completions + 1"
    />
  `,
})
class HostForm {
  readonly code = new FormControl('', { nonNullable: true, validators: Validators.required });
  completions = 0;
}

describe('CodeInput', () => {
  let fixture: ComponentFixture<HostForm>;
  let host: HostForm;
  let input: CodeInput;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HostForm],
      providers: [provideIonicAngular()],
    });
    fixture = TestBed.createComponent(HostForm);
    host = fixture.componentInstance;
    fixture.detectChanges();
    input = fixture.debugElement.query(By.directive(CodeInput)).componentInstance as CodeInput;
  });

  // El control interno de las casillas (el que usa Ionic)
  function boxes(): FormControl<string> {
    return (input as unknown as { code: FormControl<string> }).code;
  }

  it('renders six boxes that offer the code received', () => {
    const otp = fixture.nativeElement.querySelector('ion-input-otp') as HTMLIonInputOtpElement;

    expect(otp).toHaveLength(6);
    expect(otp.getAttribute('autocomplete')).toBe('one-time-code');
  });

  it('passes what is typed to the form, which becomes touched', () => {
    boxes().setValue('042137');

    expect(host.code.value).toBe('042137');
    expect(host.code.touched).toBe(true);
  });

  it('shows the value the form sets and clears it untouched', () => {
    host.code.setValue('123456');
    expect(boxes().value).toBe('123456');

    boxes().markAsTouched();
    host.code.reset();

    expect(boxes().value).toBe('');
    expect(boxes().touched).toBe(false);
  });

  it('follows the form when it is disabled and enabled', () => {
    host.code.disable();
    expect(boxes().disabled).toBe(true);

    host.code.enable();
    expect(boxes().enabled).toBe(true);
  });

  it('tells when the six boxes are filled, to send the code without a button', () => {
    const otp = fixture.nativeElement.querySelector('ion-input-otp') as HTMLElement;

    otp.dispatchEvent(new CustomEvent('ionComplete', { detail: { value: '042619' } }));

    expect(host.completions).toBe(1);
  });

  it('shakes, vibrates and stays red until it is typed again when the code is wrong', () => {
    vi.useFakeTimers();
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((step) => {
      step(0);
      return 0;
    });

    input.shake();

    expect(input.isShaking()).toBe(true);
    expect(vibrate).toHaveBeenCalledWith(400);
    vi.advanceTimersByTime(400);
    expect(input.isShaking()).toBe(false);
    // Sigue en rojo con el foco, hasta que se escribe
    expect(input.isWrong()).toBe(true);
    fixture.nativeElement
      .querySelector('ion-input-otp')
      .dispatchEvent(new CustomEvent('ionInput', { detail: { value: '1' } }));
    expect(input.isWrong()).toBe(false);
    vi.useRealTimers();
  });

  // Las casillas de Ionic: en jsdom puede que no las pinte, así que se crean
  // si faltan (con la etiqueta fija en inglés que les pone Ionic)
  function digits(otp: HTMLElement): HTMLInputElement[] {
    if (otp.querySelectorAll('input').length === 0) {
      for (let position = 1; position <= 6; position++) {
        const digit = document.createElement('input');
        digit.setAttribute('aria-label', `Input ${position} of 6`);
        otp.appendChild(digit);
      }
    }
    return Array.from(otp.querySelectorAll('input'));
  }

  it('labels each box «Dígito n de 6» instead of the English label of Ionic', async () => {
    const otp = fixture.nativeElement.querySelector('ion-input-otp') as HTMLIonInputOtpElement;
    const boxes = digits(otp);

    await (input as unknown as { labelDigits(e: HTMLElement): Promise<void> }).labelDigits(otp);

    expect(boxes.map((box) => box.getAttribute('aria-label'))).toEqual([
      'Dígito 1 de 6',
      'Dígito 2 de 6',
      'Dígito 3 de 6',
      'Dígito 4 de 6',
      'Dígito 5 de 6',
      'Dígito 6 de 6',
    ]);
  });

  // Cuando Ionic ya ha dibujado las casillas (recién aparecidas, espera)
  it('moves the focus to the first box when the code is wrong', async () => {
    const otp = fixture.nativeElement.querySelector('ion-input-otp') as HTMLIonInputOtpElement;
    const setFocus = vi.fn().mockResolvedValue(undefined);
    otp.setFocus = setFocus;
    otp.classList.add('hydrated');

    input.shake();

    await vi.waitFor(() => expect(setFocus).toHaveBeenCalledWith(0));
    expect(input.isWrong()).toBe(true);
  });

  it('moves the focus to the first box on request', async () => {
    const otp = fixture.nativeElement.querySelector('ion-input-otp') as HTMLIonInputOtpElement;
    const setFocus = vi.fn().mockResolvedValue(undefined);
    otp.setFocus = setFocus;
    otp.classList.add('hydrated');

    input.focusFirst();

    await vi.waitFor(() => expect(setFocus).toHaveBeenCalledWith(0));
  });
});

// En una ventana, el foco va a la primera casilla al aparecer; en una
// pantalla, no: va a su título (ScreenFocusService)
@Component({
  imports: [ReactiveFormsModule, CodeInput],
  template: `<app-code-input [formControl]="code" labelledBy="x" [focusOnStart]="focusOnStart" />`,
})
class HostFocus {
  readonly code = new FormControl('', { nonNullable: true });
  focusOnStart = true;
}

describe('CodeInput focus when it appears', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function render(focusOnStart: boolean): Promise<MockInstance> {
    TestBed.configureTestingModule({ imports: [HostFocus], providers: [provideIonicAngular()] });
    const fixture = TestBed.createComponent(HostFocus);
    fixture.componentInstance.focusOnStart = focusOnStart;
    // En la clase del elemento de Ionic: así vale ya en el primer pintado,
    // que es cuando CodeInput decide si enfoca
    const otpClass = customElements.get('ion-input-otp') as { prototype: HTMLIonInputOtpElement };
    const otpFocus = vi.spyOn(otpClass.prototype, 'setFocus').mockResolvedValue(undefined);
    fixture.detectChanges();
    await fixture.whenStable();
    return otpFocus;
  }

  it('takes the focus by default (in a window)', async () => {
    expect(await render(true)).toHaveBeenCalledWith(0);
  });

  it('leaves it to the screen title with focusOnStart false', async () => {
    expect(await render(false)).not.toHaveBeenCalled();
  });
});
