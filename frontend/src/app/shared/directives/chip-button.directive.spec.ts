import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { IonChip, provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import { ChipButton } from './chip-button.directive';

@Component({
  imports: [ChipButton, IonChip],
  template: `<ion-chip appChipButton (click)="handleClick()">Anteriores</ion-chip>`,
})
class HostComponent {
  readonly handleClick = vi.fn();
}

describe('ChipButton', () => {
  let fixture: ComponentFixture<HostComponent>;
  let chip: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideIonicAngular()],
    });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    chip = (fixture.nativeElement as HTMLElement).querySelector('ion-chip') as HTMLElement;
  });

  function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, cancelable: true, ...init });
    chip.dispatchEvent(event);
    return event;
  }

  it('is a button that gets the focus with Tab', () => {
    expect(chip.getAttribute('role')).toBe('button');
    expect(chip.getAttribute('tabindex')).toBe('0');
  });

  it('is pressed with Enter and with Space, without scrolling the page', () => {
    const enter = press('Enter');
    const space = press(' ');

    expect(fixture.componentInstance.handleClick).toHaveBeenCalledTimes(2);
    expect(enter.defaultPrevented).toBe(true);
    expect(space.defaultPrevented).toBe(true);
  });

  it('is not pressed again while the key is held down, nor by other keys', () => {
    press('Enter', { repeat: true });
    press('a');

    expect(fixture.componentInstance.handleClick).not.toHaveBeenCalled();
  });

  // La onda gris de Ionic al pulsarlo, dentro del chip: se quita
  it('has no ripple when pressed', async () => {
    await vi.waitFor(() => expect(chip.shadowRoot).not.toBeNull(), { timeout: 5000 });
    await vi.waitFor(() => expect(chip.shadowRoot?.querySelector('slot')).not.toBeNull(), {
      timeout: 5000,
    });
    await vi.waitFor(() => expect(chip.shadowRoot?.querySelector('ion-ripple-effect')).toBeNull(), {
      timeout: 5000,
    });
  });
});
