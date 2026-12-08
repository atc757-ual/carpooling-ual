import { Component, computed, inject, input } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { TranslocoPipe } from '@jsverse/transloco';
import { shieldCheckmarkOutline } from 'ionicons/icons';
import { ThemeService } from '../../../../core/services/ui/theme.service';
import { BrandLogo } from '../../ui/brand-logo/brand-logo';
import { LanguageSwitch } from '../../ui/language-switch/language-switch';

export type AuthLayoutVariant = 'welcome' | 'form';

const ILLUSTRATION_LIGHT = 'images/welcome-illustration.svg';
const ILLUSTRATION_DARK = 'images/welcome-illustration-dark.svg';

// Layout de las pantallas sin sesión (bienvenida, login, registro, recuperar
// la contraseña). Cada pantalla lo pone dentro de su ion-content con su
// contenido, que va entre el logotipo y el pie de confianza (lo marcado con
// el atributo authLayoutTop va encima del logotipo):
// - Escritorio (≥ 768px): a la izquierda (más ancha) y igual en todas, la
//   ilustración con el lema de la marca debajo; a la derecha, el contenido.
// - Móvil: una sola columna. La bienvenida lleva la ilustración bajo el
//   logotipo y el pie; los formularios, el logotipo con su lema y sin pie.
@Component({
  selector: 'app-auth-layout',
  imports: [BrandLogo, IonIcon, LanguageSwitch, TranslocoPipe],
  templateUrl: './auth-layout.html',
  styleUrl: './auth-layout.scss',
})
export class AuthLayout {
  private readonly theme = inject(ThemeService);

  readonly variant = input<AuthLayoutVariant>('form');
  readonly showLanguageSwitch = input(false);

  protected readonly shieldIcon = shieldCheckmarkOutline;
  protected readonly isWelcome = computed(() => this.variant() === 'welcome');
  // El dibujo tiene su versión de noche para el modo oscuro
  protected readonly illustration = computed(() =>
    this.theme.isDark() ? ILLUSTRATION_DARK : ILLUSTRATION_LIGHT,
  );
}
