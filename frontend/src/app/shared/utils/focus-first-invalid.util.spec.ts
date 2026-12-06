import { vi } from 'vitest';
import { focusFirstInvalidField } from './focus-first-invalid.util';

describe('focusFirstInvalidField', () => {
  let form: HTMLElement;

  beforeEach(() => {
    // Una ventana que otro spec dejó abierta atraparía el foco (Ionic)
    document.querySelectorAll('ion-popover, ion-modal').forEach((overlay) => overlay.remove());
    form = document.createElement('form');
    document.body.appendChild(form);
  });

  afterEach(() => {
    form.remove();
  });

  it('focuses the first touched field with an error, through Ionic setFocus', async () => {
    form.innerHTML = `
      <ion-input class="ion-valid ion-touched"></ion-input>
      <ion-input id="email" class="ion-invalid ion-touched"></ion-input>
      <ion-checkbox class="ion-invalid ion-touched"></ion-checkbox>`;
    const email = form.querySelector('#email') as HTMLElement & { setFocus: () => Promise<void> };
    email.setFocus = vi.fn().mockResolvedValue(undefined);

    await expect(focusFirstInvalidField(form)).resolves.toBe(true);

    expect(email.setFocus).toHaveBeenCalled();
  });

  it('falls back to focus() when the element has no setFocus', async () => {
    form.innerHTML = '<ion-checkbox class="ion-invalid ion-touched" tabindex="0"></ion-checkbox>';
    const checkbox = form.querySelector('ion-checkbox') as HTMLElement;

    await focusFirstInvalidField(form);

    expect(document.activeElement).toBe(checkbox);
  });

  it('returns false when no field shows an error', async () => {
    form.innerHTML = '<ion-input class="ion-invalid ion-untouched"></ion-input>';

    await expect(focusFirstInvalidField(form)).resolves.toBe(false);
  });
});
