import { computed, linkedSignal, WritableSignal } from '@angular/core';
import {
  AdminPlatformSettings,
  PlatformSettingsChange,
} from '../../../core/models/admin-settings.model';

type DailyKey = 'dailySimulation' | 'dailySimulationScenario' | 'dailySimulationTimeWindowMin';

interface Dependencies {
  settings: () => AdminPlatformSettings | undefined;
  isSaving: () => boolean;
  // Guarda el cambio y enseña el mensaje; false si no se pudo
  save: (change: PlatformSettingsChange, message: string) => Promise<boolean>;
}

// La sección «Simulación diaria» de Ajustes: el interruptor, el escenario y
// el margen horario (0: el del escenario). Cada cambio se guarda al momento
// y, si falla, vuelve a lo guardado. La plantilla está en la página
export class DailySimulationControls {
  readonly isChecked = linkedSignal(() => this.deps.settings()?.dailySimulation ?? false);
  readonly scenario = linkedSignal(() => this.deps.settings()?.dailySimulationScenario ?? 'S1');
  readonly scenarioOptions = ['S1', 'S2', 'S3', 'S4', 'S5'];
  readonly timeWindow = linkedSignal(() => this.deps.settings()?.dailySimulationTimeWindowMin ?? 0);
  // El guardado aunque no esté entre las opciones (p. ej. tras una sugerencia)
  readonly timeWindowOptions = computed(() =>
    [...new Set([0, 15, 25, 35, 45, 60, this.timeWindow()])].sort((a, b) => a - b),
  );

  constructor(private readonly deps: Dependencies) {}

  handleToggle(isChecked: boolean): Promise<void> {
    return this.apply('dailySimulation', isChecked, {
      target: this.isChecked,
      message: isChecked
        ? 'Simulación diaria encendida: se simulan los días que faltan.'
        : 'Simulación diaria apagada: los días ya simulados se quedan.',
    });
  }

  handleScenario(scenario: string): Promise<void> {
    return this.apply('dailySimulationScenario', scenario, {
      target: this.scenario,
      message: `Los días nuevos se simulan con ${scenario}.`,
    });
  }

  handleTimeWindow(minutes: number): Promise<void> {
    return this.apply('dailySimulationTimeWindowMin', minutes, {
      target: this.timeWindow,
      message:
        minutes === 0
          ? 'Los días nuevos usan el margen del escenario.'
          : `Los días nuevos se simulan con un margen de ${minutes} min.`,
    });
  }

  private async apply<K extends DailyKey>(
    key: K,
    value: AdminPlatformSettings[K],
    { target, message }: { target: WritableSignal<AdminPlatformSettings[K]>; message: string },
  ): Promise<void> {
    const saved = this.deps.settings()?.[key];
    if (value === saved || this.deps.isSaving()) {
      return;
    }
    target.set(value);
    const isSaved = await this.deps.save({ [key]: value }, message);
    if (!isSaved && saved !== undefined) {
      target.set(saved);
    }
  }
}
