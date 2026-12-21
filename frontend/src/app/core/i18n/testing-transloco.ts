import {
  EnvironmentProviders,
  inject,
  Injectable,
  InjectionToken,
  makeEnvironmentProviders,
  provideAppInitializer,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { setAppLocale } from './app-locale';
import { provideTransloco, TranslocoService } from '@jsverse/transloco';
import type { TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import enDictionary from '../../../../public/i18n/en.json';
import esDictionary from '../../../../public/i18n/es.json';

const TEST_TRANSLATIONS = new InjectionToken<Record<string, Record<string, unknown>>>(
  'TEST_TRANSLATIONS',
);

const DEFAULT_TEST_TRANSLATIONS: Record<string, Record<string, unknown>> = {
  es: {
    brand: { tagline: 'Sistema de movilidad compartida' },
    common: {
      accept: 'Aceptar',
      cancel: 'Cancelar',
      close: 'Cerrar',
      back: 'Volver',
      greeting: '¡Hola, {{ name }}!',
      countryPrefixLabel: 'Prefijo del país: {{ prefix }}',
      countryPrefixList: 'Prefijos telefónicos disponibles',
      nav: {
        mainAria: 'Principal',
        skipToContent: 'Saltar al contenido',
        search: 'Buscar',
        publish: 'Publicar',
        trips: 'Tus viajes',
        messages: 'Mensajes',
        profile: 'Mi perfil',
        admin: 'Panel de administración',
        logout: 'Cerrar sesión',
        logoutShort: 'Salir',
        liveTrip: 'En curso',
        liveTripOpen: 'Abrir el viaje en curso',
        home: 'Inicio',
        liveTripLoading: 'Cargando tu viaje',
        liveTripNone: 'Inicio, aún no tienes viajes confirmados',
        nextTripOpen: '{{ when }}, abrir tu próximo viaje',
        newMessages: '(mensajes nuevos)',
        notifications: 'Notificaciones',
        notificationsWithCount: {
          one: 'Notificaciones, 1 sin leer',
          other: 'Notificaciones, {{ count }} sin leer',
        },
      },
      logoutConfirm: {
        title: '¿Cerrar sesión?',
        message: 'Podrás volver cuando quieras con tu correo UAL y tu contraseña.',
        confirm: 'Cerrar sesión',
      },
      footer: {
        rights: '© {{ year }} Carpooling UAL. Todos los derechos reservados.',
        githubAria: 'GitHub del autor',
        linkedinAria: 'LinkedIn del autor',
        developedBy: 'Desarrollado por Alex Taquila',
      },
      pagination: {
        aria: 'Paginación',
        empty: '0 de 0',
        range: '{{ start }}–{{ end }} de {{ total }}',
        previous: 'Anterior',
        next: 'Siguiente',
      },
      seatStepper: {
        decrease: 'Una plaza menos',
        increase: 'Una plaza más',
      },
      datetime: {
        today: 'Hoy',
        tomorrow: 'Mañana',
      },
      faq: {
        title: 'Preguntas frecuentes',
      },
      steps: {
        caption: 'Paso {{ current }} de {{ total }} · {{ step }}',
      },
      legal: {
        loadError: 'No hemos podido cargar el texto. Comprueba tu conexión e inténtalo de nuevo.',
        loadingAria: 'Cargando el texto',
        changesInVersion: 'Qué ha cambiado en la versión {{ version }}',
        documents: {
          terms: 'Condiciones de uso',
          privacy: 'Política de privacidad',
          driver_declaration: 'Declaración responsable del conductor',
          vehicle_declaration: 'Declaración del vehículo',
          location: 'Uso de la ubicación',
        },
      },
      reasonModal: {
        defaultLabel: 'Motivo',
        helperText: 'Mínimo {{ min }} caracteres. Queda registrado.',
      },
      countdown: {
        resendIn: 'Reenviar código en {{ time }}',
        resend: 'Reenviar código',
      },
      routeTimeline: {
        aria: 'Trayecto',
      },
      licensePlate: {
        aria: 'Matrícula {{ plate }}',
      },
    },
    auth: {
      layout: {
        verifiedCommunity: 'Comunidad UAL · Perfiles verificados',
        trustNoticeWelcome: 'Verificamos tu correo UAL para conectar con tu comunidad.',
        trustNoticeForm:
          'Verificamos tu correo institucional para que este sea un espacio seguro para la comunidad universitaria.',
        eyebrow: 'Movilidad compartida',
        visualTitle: 'El campus nos une. El camino, también.',
        visualDescription:
          'Viaja con personas de tu universidad y haz del trayecto algo más que un desplazamiento.',
        back: 'Volver',
        language: 'Idioma',
      },
      welcome: {
        title: 'Te damos la bienvenida',
        createAccount: 'Crear mi cuenta',
        alreadyHaveAccount: 'Ya tengo cuenta',
      },
      accountCreated: {
        title: '¡Cuenta creada con éxito!',
        verifiedTitle: '¡Correo verificado!',
        subtitle:
          'Ya formas parte de Carpooling UAL. Todo listo para empezar a compartir tus trayectos.',
        verifiedSubtitle: 'Ya puedes buscar un viaje o compartir el tuyo con la comunidad.',
        exploreButton: 'Empezar a explorar',
        laterButton: 'Entrar más tarde',
      },
      emailSuggestions: {
        label: 'Sugerencias de correo',
        students: 'Estudiantes',
        staff: 'Personal',
      },
      login: { emailLabel: 'Correo electrónico' },
      password: { show: 'Mostrar contraseña', hide: 'Ocultar contraseña' },
      validation: {
        emailRequired: 'Introduce tu correo electrónico.',
        emailInvalid: 'Introduce un correo válido.',
        emailDomain: 'Usa tu correo de la Universidad de Almería.',
        nameInvalid: 'Usa solo letras; entre palabras, un espacio, un guion o un apóstrofo.',
      },
      newPassword: {
        mismatchError: 'Las contraseñas no coinciden',
        confirmError: 'Repite la contraseña nueva.',
        confirmRequired: 'Repite tu nueva contraseña.',
      },
      errors: {
        invalidCredentials: 'Correo o contraseña incorrectos.',
        unavailable: 'El servicio no está disponible ahora mismo. Inténtalo más tarde.',
        invalidCode: 'Ese código no es válido. Revisa los 6 dígitos o pide uno nuevo.',
        tooManyAttempts: 'Has fallado demasiadas veces. Pide un código nuevo.',
        tooManyLogins: 'Demasiados intentos fallidos. Vuelve a probar en 5 minutos.',
        passwordUnchanged: 'La contraseña nueva tiene que ser distinta de la actual.',
        emailRegistered: 'Ya hay una cuenta con este correo.',
      },
    },
  },
};

function mergeTranslations(
  base: Record<string, unknown>,
  overrides: Record<string, unknown>,
): Record<string, unknown> {
  const merged = { ...base };
  for (const [key, value] of Object.entries(overrides)) {
    const baseValue = merged[key];
    merged[key] =
      value && typeof value === 'object' && !Array.isArray(value)
        ? mergeTranslations(
            (baseValue as Record<string, unknown> | undefined) ?? {},
            value as Record<string, unknown>,
          )
        : value;
  }
  return merged;
}

@Injectable()
class TestingTranslocoLoader implements TranslocoLoader {
  private readonly translations = inject(TEST_TRANSLATIONS, { optional: true }) ?? {};

  getTranslation(lang: string) {
    return of(this.translations[lang] ?? {});
  }
}

export function provideTestingTransloco(
  translations: Record<string, Record<string, unknown>> = {},
): EnvironmentProviders {
  // Cada spec empieza en español, también el formato de fechas y números
  // (otro spec puede haberlo dejado en inglés)
  setAppLocale('es');
  try {
    globalThis.localStorage?.setItem('carpooling_language', 'es');
  } catch {
    // El almacenamiento puede no estar disponible en el entorno de pruebas
  }

  // Los diccionarios reales de base: las etiquetas compartidas usan el
  // `translate()` global, que traduce con la última instancia creada, sea del
  // spec que sea; así no dependen del orden en que se ejecutan los specs
  const mergedTranslations: Record<string, Record<string, unknown>> = {
    es: mergeTranslations(esDictionary, DEFAULT_TEST_TRANSLATIONS['es'] ?? {}),
    en: mergeTranslations(enDictionary, DEFAULT_TEST_TRANSLATIONS['en'] ?? {}),
  };
  for (const [language, dictionary] of Object.entries(translations)) {
    mergedTranslations[language] = mergeTranslations(
      mergedTranslations[language] ?? {},
      dictionary,
    );
  }
  return makeEnvironmentProviders([
    { provide: TEST_TRANSLATIONS, useValue: mergedTranslations },
    provideTransloco({
      config: {
        availableLangs: ['es', 'en'],
        defaultLang: 'es',
        reRenderOnLangChange: true,
      },
      loader: TestingTranslocoLoader,
    }),
    provideAppInitializer(() => {
      const transloco = inject(TranslocoService);
      for (const [lang, dict] of Object.entries(mergedTranslations)) {
        transloco.setTranslation(dict, lang);
      }
    }),
  ]);
}

export function provideTranslocoTestingSupport(
  translations: Record<string, Record<string, unknown>> = {},
): EnvironmentProviders {
  return provideTestingTransloco(translations);
}

// Con los diccionarios reales de la app: para los specs que comprueban los
// textos de una pantalla ya traducida
export function provideAppTransloco(): EnvironmentProviders {
  return provideTestingTransloco({ es: esDictionary, en: enDictionary });
}

// Para los specs de funciones que usan el `translate()` global de Transloco
// (etiquetas compartidas): lo deja listo en español con los diccionarios
// reales. Se llama en un beforeEach
export function initAppTranslations(): void {
  TestBed.configureTestingModule({ providers: [provideAppTransloco()] });
  TestBed.inject(TranslocoService).setActiveLang('es');
  setAppLocale('es');
}
