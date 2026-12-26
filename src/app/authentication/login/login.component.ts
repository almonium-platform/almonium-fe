import {Component, ChangeDetectionStrategy} from '@angular/core';
import {AuthComponent} from "../auth/auth.component";
import {ParticlesComponent} from "../../shared/particles/particles.component";
import {NgTemplateOutlet} from "@angular/common";

@Component({
  selector: 'app-login',
  imports: [
    AuthComponent,
    ParticlesComponent,
    NgTemplateOutlet
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './login.component.html',
  /* The page paints its own ground: the root behind it is Taiga's grey in the dark theme. */
  styles: `
    :host {
      display: block;
      min-height: 100vh;
      background: var(--page-ground);
    }
  `,
})
export class LoginComponent {
}
