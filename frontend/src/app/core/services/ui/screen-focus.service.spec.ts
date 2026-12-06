import { TestBed } from '@angular/core/testing';
import { Event, NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import { findScreenHeading, ScreenFocusService } from './screen-focus.service';

// jsdom no calcula estilos ni tiene checkVisibility: lo oculto se marca con
// el atributo hidden y se simula con él
function mockVisibility(): void {
  HTMLElement.prototype.checkVisibility = function (this: HTMLElement): boolean {
    return this.closest('[hidden]') === null;
  };
}

function restoreVisibility(): void {
  delete (HTMLElement.prototype as Partial<HTMLElement>).checkVisibility;
}

describe('findScreenHeading', () => {
  let root: HTMLElement;

  beforeEach(() => {
    mockVisibility();
    root = document.createElement('div');
    document.body.appendChild(root);
  });

  afterEach(() => {
    root.remove();
    restoreVisibility();
    vi.restoreAllMocks();
  });

  it('picks the heading of the innermost visible page over the shared one of the tabs', () => {
    root.innerHTML = `
      <div class="ion-page">
        <h1 id="tabs">Mi perfil</h1>
        <div class="ion-page"><h1 id="inner">Preferencias</h1></div>
      </div>`;

    expect(findScreenHeading(root)?.id).toBe('inner');
  });

  it('skips headings that are not shown or hidden from screen readers', () => {
    root.innerHTML = `
      <div class="ion-page" hidden><h1 id="previous">Antes</h1></div>
      <div class="ion-page" aria-hidden="true"><h1 id="leaving">Saliendo</h1></div>
      <div class="ion-page"><h1 id="desktop" hidden>Escritorio</h1><h1 id="mobile">Móvil</h1></div>`;

    expect(findScreenHeading(root)?.id).toBe('mobile');
  });

  it('falls back to the layout boxes where checkVisibility does not exist (old Safari)', () => {
    restoreVisibility();
    root.innerHTML = '<h1 id="shown">Visible</h1><h1 id="gone">Oculto</h1>';
    const shown = root.querySelector('#shown') as HTMLElement;
    vi.spyOn(shown, 'getClientRects').mockReturnValue([new DOMRect()] as unknown as DOMRectList);

    expect(findScreenHeading(root)?.id).toBe('shown');
  });

  it('accepts an ARIA heading of level 1 and returns null without any', () => {
    root.innerHTML = '<div role="heading" aria-level="1" id="aria">Título</div>';
    expect(findScreenHeading(root)?.id).toBe('aria');

    root.innerHTML = '<h2>Sin título principal</h2>';
    expect(findScreenHeading(root)).toBeNull();
  });
});

describe('ScreenFocusService', () => {
  let events: Subject<Event>;
  let page: HTMLElement;

  function navigate(url: string): void {
    events.next(new NavigationEnd(1, url, url));
  }

  function showScreen(title: string): HTMLElement {
    page.innerHTML = `<div class="ion-page"><h1>${title}</h1></div>`;
    return page.querySelector('h1') as HTMLElement;
  }

  beforeEach(() => {
    // Una ventana que otro spec dejó abierta atraparía el foco (Ionic)
    document.querySelectorAll('ion-popover, ion-modal').forEach((overlay) => overlay.remove());
    (document.activeElement as HTMLElement | null)?.blur();
    vi.useFakeTimers();
    mockVisibility();
    events = new Subject<Event>();
    page = document.createElement('div');
    document.body.appendChild(page);
    TestBed.configureTestingModule({
      providers: [{ provide: Router, useValue: { events } }],
    });
    TestBed.inject(ScreenFocusService).start();
  });

  afterEach(() => {
    page.remove();
    restoreVisibility();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('leaves the first load to the browser and then focuses the heading of each new screen', () => {
    const welcome = showScreen('Te damos la bienvenida');
    navigate('/auth/welcome');
    vi.advanceTimersByTime(500);
    expect(document.activeElement).not.toBe(welcome);

    const register = showScreen('Crear cuenta');
    navigate('/auth/register');
    vi.advanceTimersByTime(100);

    expect(document.activeElement).toBe(register);
    expect(register.getAttribute('tabindex')).toBe('-1');
  });

  it('does nothing when only the query string changes', () => {
    navigate('/tabs/trips');
    const trips = showScreen('Tus viajes');
    navigate('/tabs/trips?filter=past');
    vi.advanceTimersByTime(500);

    expect(document.activeElement).not.toBe(trips);
  });

  it('waits for the new screen to be shown before focusing its heading', () => {
    navigate('/auth/login');
    navigate('/auth/forgot-password');
    vi.advanceTimersByTime(300);

    const title = showScreen('Recuperar contraseña');
    vi.advanceTimersByTime(100);

    expect(document.activeElement).toBe(title);
  });

  it('does not take the focus away from a field the user is already typing in', () => {
    navigate('/auth/login');
    page.innerHTML =
      '<div class="ion-page"><h1>Recuperar contraseña</h1><input id="email" /></div>';
    const email = page.querySelector('#email') as HTMLInputElement;

    navigate('/auth/forgot-password');
    email.focus();
    vi.advanceTimersByTime(500);

    expect(document.activeElement).toBe(email);
  });

  it('keeps the focus in an open window', () => {
    navigate('/tabs/profile');
    const modal = document.createElement('ion-modal');
    modal.classList.add('show-modal');
    document.body.appendChild(modal);
    const heading = showScreen('Mi perfil');

    navigate('/tabs/profile/settings');
    vi.advanceTimersByTime(500);

    expect(document.activeElement).not.toBe(heading);
    modal.remove();
  });

  // «Tu solicitud» mientras carga y, al llegar los datos, «Viajas · Hoy · 23:40»
  it('follows the heading when the loading one is replaced by the final one', () => {
    showScreen('Inicio');
    navigate('/tabs/search');
    const loading = showScreen('Tu solicitud');
    navigate('/tabs/trips/requests/1');
    vi.advanceTimersByTime(100);
    expect(document.activeElement).toBe(loading);

    const final = showScreen('Viajas · Hoy · 23:40');
    vi.advanceTimersByTime(200);

    expect(document.activeElement).toBe(final);
  });

  it('stops following the heading once the user moves on', () => {
    showScreen('Inicio');
    navigate('/tabs/search');
    showScreen('Tu solicitud');
    navigate('/tabs/trips/requests/1');
    vi.advanceTimersByTime(100);
    const field = document.createElement('input');
    document.body.append(field);
    field.focus();

    showScreen('Viajas · Hoy · 23:40');
    vi.advanceTimersByTime(3000);

    expect(document.activeElement).toBe(field);
    field.remove();
  });

  it('keeps the heading that stays, and a new screen cuts the watch short', () => {
    showScreen('Inicio');
    navigate('/tabs/search');
    const trips = showScreen('Tus viajes');
    navigate('/tabs/trips');
    vi.advanceTimersByTime(600);
    expect(document.activeElement).toBe(trips);

    const profile = showScreen('Mi perfil');
    navigate('/tabs/profile');
    vi.advanceTimersByTime(3000);

    expect(document.activeElement).toBe(profile);
  });
});
