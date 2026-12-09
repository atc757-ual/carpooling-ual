import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { ConfirmService } from '../../../../core/services/ui/confirm.service';
import { ExternalMailRecipients, MAX_RECIPIENTS, recipientError } from './external-mail-recipients';

describe('ExternalMailRecipients', () => {
  let fixture: ComponentFixture<ExternalMailRecipients>;
  let emitted: string[][];
  const ask = vi.fn();

  async function render(recipients: string[]): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [ExternalMailRecipients],
      providers: [provideIonicAngular(), { provide: ConfirmService, useValue: { ask } }],
    });
    fixture = TestBed.createComponent(ExternalMailRecipients);
    fixture.componentRef.setInput('recipients', recipients);
    emitted = [];
    fixture.componentInstance.recipientsChange.subscribe((list) => emitted.push(list));
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  // El campo, como lo escribiría el administrador
  function type(address: string): void {
    fixture.componentInstance.address.setValue(address);
  }

  it('says why an address cannot be added', () => {
    expect(recipientError('ana@gmail.com', ['ana@gmail.com'])).toBe('Ya está en la lista.');
    const full = Array.from({ length: MAX_RECIPIENTS }, (_, i) => `p${i}@ual.es`);
    expect(recipientError('ana@gmail.com', full)).toBe(
      `Como mucho, ${MAX_RECIPIENTS} direcciones.`,
    );
    expect(recipientError('ana@gmail.com', [])).toBeNull();
  });

  it('shows one row per address, each with its remove button', async () => {
    const root = await render(['ana@gmail.com', 'bob@ual.es']);

    expect(root.querySelector('ion-list')?.getAttribute('aria-labelledby')).toBe(
      'recipients-title',
    );
    expect([...root.querySelectorAll('ion-item')].map((item) => item.textContent?.trim())).toEqual([
      'ana@gmail.com',
      'bob@ual.es',
    ]);
    // Ionic pasa el aria-label («Quitar ana@gmail.com») a su botón interno
    expect(root.querySelectorAll('ion-item ion-button[title="Quitar"]')).toHaveLength(2);
  });

  it('says there is none yet', async () => {
    const root = await render([]);
    expect(root.textContent).toContain('Ninguna todavía.');
    expect(root.querySelector('ion-list')).toBeNull();
  });

  it('adds a valid address in lowercase and empties the field', async () => {
    await render(['ana@gmail.com']);

    type(' Bob@UAL.es ');
    fixture.componentInstance.handleAdd();

    expect(emitted).toEqual([['ana@gmail.com', 'bob@ual.es']]);
    expect(fixture.componentInstance.errorText()).toBeNull();
  });

  it('does not add an empty, invalid or repeated address and says why', async () => {
    await render(['ana@gmail.com']);

    fixture.componentInstance.handleAdd();
    expect(fixture.componentInstance.errorText()).toContain('Escribe un correo válido');
    type('bob');
    fixture.componentInstance.handleAdd();
    expect(fixture.componentInstance.errorText()).toContain('Escribe un correo válido');
    type('ANA@gmail.com');
    fixture.componentInstance.handleAdd();
    expect(fixture.componentInstance.errorText()).toBe('Ya está en la lista.');

    expect(emitted).toEqual([]);
  });

  it('removes an address once confirmed', async () => {
    await render(['ana@gmail.com', 'bob@ual.es']);
    ask.mockResolvedValue(true);

    await fixture.componentInstance.handleRemove('ana@gmail.com');

    expect(ask).toHaveBeenCalledWith(
      expect.objectContaining({
        header: '¿Quitar esta dirección?',
        message: expect.stringContaining('ana@gmail.com') as unknown,
        confirmText: 'Quitar',
      }),
    );
    expect(emitted).toEqual([['bob@ual.es']]);
  });

  it('keeps the address when the removal is not confirmed', async () => {
    await render(['ana@gmail.com', 'bob@ual.es']);
    ask.mockResolvedValue(false);

    await fixture.componentInstance.handleRemove('ana@gmail.com');

    expect(emitted).toEqual([]);
  });
});
