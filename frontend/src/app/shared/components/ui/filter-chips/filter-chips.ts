import { ChipButton } from '../../../directives/chip-button.directive';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { IonChip } from '@ionic/angular';

// Color del punto que acompaña a la opción (el de su etiqueta en la lista)
export type FilterChipTone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

export interface FilterChipOption {
  value: string;
  label: string;
  tone?: FilterChipTone;
}

// Un filtro del panel como un grupo de chips (fieldset con su leyenda): una
// opción para quitarlo («Todos») y una por valor; la elegida, en azul y con
// aria-pressed. Avisa del valor elegido (null para «Todos»)
@Component({
  selector: 'app-filter-chips',
  imports: [ChipButton, IonChip],
  templateUrl: './filter-chips.html',
  styleUrl: './filter-chips.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilterChips {
  readonly legend = input.required<string>();
  readonly options = input.required<readonly FilterChipOption[]>();
  readonly value = input<string | null | undefined>(null);
  // Texto de la opción sin filtro; null para no ofrecerla (p. ej. si el filtro
  // siempre tiene un valor)
  readonly allLabel = input<string | null>('Todos');
  // La leyenda solo para los lectores de pantalla, cuando las opciones ya se
  // explican solas (p. ej. Próximos · Anteriores en Tus viajes)
  readonly isLegendHidden = input(false);
  // En una sola línea, que se desplaza de lado si no cabe (p. ej. en el móvil)
  readonly isSingleLine = input(false);
  // Más pequeñas (8px de relleno), p. ej. para elegir qué ver en «En curso»
  readonly isCompact = input(false);
  readonly valueChange = output<string | null>();
}
