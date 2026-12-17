import { Component, computed, inject, resource, signal } from '@angular/core';
import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonItem,
  IonList,
} from '@ionic/angular';
import { TwinSuggestion } from '../../../../core/models/admin-twin-suggestion.model';
import { ApiError } from '../../../../core/models/api-error.model';
import { AdminTwinSuggestionsService } from '../../../../core/services/admin/admin-twin-suggestions.service';
import { ConfirmService } from '../../../../core/services/ui/confirm.service';
import { ToastService } from '../../../../core/services/ui/toast.service';
import { AdminSectionTabs } from '../../../../shared/components/layout/admin-section-tabs/admin-section-tabs';
import { HeadingContent } from '../../../../shared/directives/heading-content.directive';
import { getErrorMessage } from '../../../../shared/utils/error-message.util';
import { DIGITAL_TWIN_TABS } from '../../admin-sections';
import { suggestionView } from './suggestion-labels';

// Las pendientes caben siempre (una por regla); del historial, las últimas
const PAGE_LIMIT = 50;

// Sugerencias del gemelo (persona en el bucle): lo que proponen las reglas
// sobre la simulación diaria, con su evidencia, para aceptarlo o descartarlo.
// Nada se aplica solo
@Component({
  selector: 'app-admin-twin-suggestions-page',
  imports: [
    AdminSectionTabs,
    HeadingContent,
    IonButton,
    IonCard,
    IonCardContent,
    IonCardHeader,
    IonCardTitle,
    IonItem,
    IonList,
  ],
  templateUrl: './admin-twin-suggestions.page.html',
  styleUrl: './admin-twin-suggestions.page.scss',
})
export class AdminTwinSuggestionsPage {
  private readonly suggestions = inject(AdminTwinSuggestionsService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);

  protected readonly sectionTabs = DIGITAL_TWIN_TABS;

  readonly list = resource({
    loader: () => this.suggestions.list({ offset: 0, limit: PAGE_LIMIT }),
  });
  // La que se está decidiendo (sus botones, desactivados)
  readonly decidingId = signal<string | null>(null);

  readonly views = computed(() => (this.list.value()?.items ?? []).map(suggestionView));
  readonly pending = computed(() =>
    this.views().filter((view) => view.suggestion.status === 'pending'),
  );
  readonly history = computed(() =>
    this.views().filter((view) => view.suggestion.status !== 'pending'),
  );

  // Si cambia la app real, se confirma antes
  async handleAccept(suggestion: TwinSuggestion): Promise<void> {
    if (suggestion.target === 'platform') {
      const isConfirmed = await this.confirm.ask({
        header: '¿Cambiar el ajuste de la app?',
        message: `Pasa de ${suggestion.currentValue} a ${suggestion.proposedValue} min para todos los usuarios, como si lo cambiaras en Ajustes. La evidencia sale de la simulación diaria, que es sintética.`,
        confirmText: 'Aceptar el cambio',
        cancelText: 'Cancelar',
      });
      if (!isConfirmed) return;
    }
    await this.decide(suggestion, {
      run: () => this.suggestions.accept(suggestion.id),
      message: 'Sugerencia aceptada: el ajuste ya ha cambiado.',
    });
  }

  async handleDismiss(suggestion: TwinSuggestion): Promise<void> {
    await this.decide(suggestion, {
      run: () => this.suggestions.dismiss(suggestion.id),
      message: 'Sugerencia descartada: no cambia nada.',
    });
  }

  private async decide(
    suggestion: TwinSuggestion,
    { run, message }: { run: () => Promise<TwinSuggestion>; message: string },
  ): Promise<void> {
    this.decidingId.set(suggestion.id);
    try {
      await run();
      void this.toast.showSuccess(message);
    } catch (error) {
      void this.toast.showError(getErrorMessage(ApiError.fromHttpError(error)));
    } finally {
      this.decidingId.set(null);
      this.list.reload();
    }
  }
}
