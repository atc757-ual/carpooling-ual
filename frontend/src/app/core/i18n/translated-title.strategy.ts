import { inject, Injectable } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { translate } from '@jsverse/transloco';

export const APP_TITLE = 'Carpooling UAL';

// El título de la pestaña: el `title` de una ruta es una clave de traducción
// («Documentos actualizados · Carpooling UAL»). Sin `title`, el título de la
// cabecera de la pantalla (`data.heading.title`, el de las pestañas: «¿A
// dónde vamos hoy? · Carpooling UAL»; WCAG 2.4.2). Sin ninguno, el nombre de
// la app, para que no se quede el de la pantalla anterior
@Injectable({ providedIn: 'root' })
export class TranslatedTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const key = this.buildTitle(snapshot) ?? headingTitle(snapshot.root);
    this.title.setTitle(key ? `${translate(key)} · ${APP_TITLE}` : APP_TITLE);
  }
}

// La clave del título de la cabecera de la pantalla más interior que lo tenga
function headingTitle(route: ActivatedRouteSnapshot): string | undefined {
  let key: string | undefined;
  for (let current: ActivatedRouteSnapshot | null = route; current; current = current.firstChild) {
    const heading = current.data['heading'] as { title?: unknown } | undefined;
    if (typeof heading?.title === 'string') {
      key = heading.title;
    }
  }
  return key;
}
