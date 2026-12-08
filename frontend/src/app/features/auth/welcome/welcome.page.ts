import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent, IonRouterLink } from '@ionic/angular';
import { TranslocoPipe } from '@jsverse/transloco';
import { AuthLayout } from '../../../shared/components/layout/auth-layout/auth-layout';

// Bienvenida (P·01): la primera pantalla sin sesión, con el acceso al
// registro y al login
@Component({
  selector: 'app-welcome',
  imports: [IonContent, IonButton, IonRouterLink, RouterLink, AuthLayout, TranslocoPipe],
  templateUrl: './welcome.page.html',
  styleUrls: ['../auth-form.scss', './welcome.page.scss'],
})
export class WelcomePage {}
