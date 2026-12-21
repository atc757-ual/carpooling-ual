import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonRouterLink,
} from '@ionic/angular';

export interface Suggestion {
  link: string;
  title: string;
  detail: string;
  icon: string;
}

let nextId = 0;

// «Te puede interesar»: una tarjeta con filas que llevan a otras pantallas
// (Publicar, Buscar, Ayuda), cada una con su icono, su título y una línea
// debajo. La usan Tus viajes y En curso, en su columna de 4. Sin filas, nada
@Component({
  selector: 'app-suggestions-card',
  imports: [
    RouterLink,
    IonRouterLink,
    IonCard,
    IonCardContent,
    IonCardHeader,
    IonCardTitle,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
  ],
  templateUrl: './suggestions-card.html',
  styleUrl: './suggestions-card.scss',
})
export class SuggestionsCard {
  readonly heading = input.required<string>();
  readonly items = input.required<readonly Suggestion[]>();

  protected readonly titleId = `suggestions-title-${nextId++}`;
}
