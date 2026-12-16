import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { IonContent, IonHeader, IonIcon, NavController } from '@ionic/angular';
import {
  arrowBackOutline,
  closeOutline,
  logOutOutline,
  menuOutline,
  moon,
  personOutline,
  sunny,
} from 'ionicons/icons';
import { TRANSLOCO_TRANSPILER, TranslocoService } from '@jsverse/transloco';
import { EMPTY, filter, fromEvent, map } from 'rxjs';
import { WELCOME_PATH } from '../../../../core/guards/redirect-paths';
import { AdminIncidentsService } from '../../../../core/services/admin/admin-incidents.service';
import { AuthService } from '../../../../core/services/auth/auth.service';
import { confirmLogout } from '../../../../core/services/auth/confirm-logout';
import { AppContextService, canUseApp } from '../../../../core/services/ui/app-context.service';
import { ContextSwitchService } from '../../../../core/services/ui/context-switch.service';
import { ConfirmService } from '../../../../core/services/ui/confirm.service';
import { HeadingContentService } from '../../../../core/services/ui/heading-content.service';
import { ThemeService } from '../../../../core/services/ui/theme.service';
import {
  ADMIN_SECTIONS,
  INCIDENTS_SECTION_PATH,
  sectionOfUrl,
} from '../../../../features/admin/admin-sections';

// El punto de corte md de theme/_breakpoints.scss
const DESKTOP_QUERY = '(min-width: 768px)';

// Marco del panel de administración (bloque b): la cabecera índigo con el
// logotipo, la navegación de las secciones (con las incidencias abiertas) y la
// cuenta del administrador, y debajo la sección abierta. Pensado para
// escritorio; en el móvil todo va en una columna
@Component({
  selector: 'app-admin-layout',
  imports: [IonHeader, IonContent, IonIcon, NgTemplateOutlet, RouterLink, RouterOutlet],
  templateUrl: './admin-layout.html',
  styleUrl: './admin-layout.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminLayout implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly incidents = inject(AdminIncidentsService);
  private readonly confirm = inject(ConfirmService);
  private readonly navController = inject(NavController);
  private readonly router = inject(Router);
  private readonly appContext = inject(AppContextService);
  private readonly contextSwitch = inject(ContextSwitchService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly theme = inject(ThemeService);
  private readonly transpiler = inject(TRANSLOCO_TRANSPILER, { optional: true });
  private readonly transloco = this.transpiler
    ? inject(TranslocoService, { optional: true })
    : null;
  protected readonly headingContent = inject(HeadingContentService);
  // En escritorio, la cabecera va dentro del contenido (ver la plantilla)
  private readonly desktopQuery = globalThis.matchMedia?.(DESKTOP_QUERY);
  protected readonly isDesktop = toSignal(
    this.desktopQuery
      ? fromEvent<MediaQueryListEvent>(this.desktopQuery, 'change').pipe(
          map(({ matches }) => matches),
        )
      : EMPTY,
    { initialValue: this.desktopQuery?.matches ?? false },
  );
  // La franja con buscador va en la cabecera solo en el móvil: en escritorio
  // la cabecera pegada mide siempre lo mismo (--admin-header-height)
  protected readonly isHeadingInHeader = computed(
    () => this.headingContent.isFixed() && !this.isDesktop(),
  );

  protected readonly sections = ADMIN_SECTIONS;
  // La sección marcada en el menú: también con una de sus pestañas abierta
  // (la Simulación es de Gemelo digital) o con un detalle
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  protected readonly activeSection = computed(() => sectionOfUrl(this.url()));
  protected readonly incidentsPath = INCIDENTS_SECTION_PATH;
  protected readonly logoutIcon = logOutOutline;
  protected readonly appIcon = personOutline;
  protected readonly menuIcon = menuOutline;
  protected readonly backIcon = arrowBackOutline;
  protected readonly closeIcon = closeOutline;
  protected readonly mobileMenuOpen = signal(false);
  // «Ir a la app» solo si la cuenta también conduce o viaja
  protected readonly canUseApp = computed(() => canUseApp(this.auth.currentUser()?.profiles ?? []));
  protected readonly email = computed(() => this.auth.currentUser()?.email ?? '');
  protected readonly openIncidents = this.incidents.openCount;
  // El icono y el texto dicen a qué modo se cambia
  protected readonly themeIcon = computed(() => (this.theme.isDark() ? sunny : moon));
  protected readonly themeLabel = computed(() =>
    this.theme.isDark() ? 'Modo claro' : 'Modo oscuro',
  );

  protected handleToggleTheme(): void {
    void this.theme.toggle();
  }

  protected toggleMobileMenu(): void {
    this.mobileMenuOpen.update((open) => !open);
  }

  protected closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  // El contador se actualiza al entrar y en cada cambio de sección
  ngOnInit(): void {
    // El panel no usa el pipe, que es quien las carga; las ventanas compartidas
    // (p. ej. la del motivo) sí necesitan los textos
    this.transloco
      ?.load(this.transloco.getActiveLang())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe();
    void this.appContext.remember('admin');
    void this.incidents.refreshOpenCount();
    // Solo con sesión: al cerrarla, el panel sigue vivo mientras se va a la
    // bienvenida, y esa navegación pedía el número sin token (401)
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd && this.auth.currentUser() !== null),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => void this.incidents.refreshOpenCount());
  }

  // A la app sin cerrar sesión (la app recuerda que se volvió a ella)
  async handleGoToApp(): Promise<void> {
    this.closeMobileMenu();
    await this.contextSwitch.switchTo('app');
  }

  // Con la misma confirmación que en la app
  async handleLogout(): Promise<void> {
    this.closeMobileMenu();
    if (!(await confirmLogout(this.confirm))) {
      return;
    }
    await this.auth.logout();
    await this.navController.navigateRoot(WELCOME_PATH);
  }
}
