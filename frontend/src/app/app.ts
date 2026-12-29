import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { StatusService } from './status/status.service';

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  protected readonly status = inject(StatusService);

  constructor() {
    this.status.check();
  }
}
