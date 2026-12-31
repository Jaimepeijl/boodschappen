import { Component, computed, input } from '@angular/core';

// Drawn for WaterPeijl, on a 24 × 24 grid.
const PATHS = {
  lijst: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  kaarten:
    'M5 4h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1M15 4h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1M5 14h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1M15 14h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1',
  huis: 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-6h4v6',
  baby: 'M12 21a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17M9 11.5h.01M15 11.5h.01M9.5 15.5a3.5 3.5 0 0 0 5 0M12 4c-1.5-1-.5-2.5 1-2',
  delen:
    'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6M18 14.5a6.5 6.5 0 0 1 3.5 5.5',
  meer: 'M5 12h.01M12 12h.01M19 12h.01',
  slepen: 'M5 8h14M5 12h14M5 16h14',
  sluiten: 'M6 6l12 12M18 6L6 18',
  klok: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2',
  label: 'M4 4h7.5l8.5 8.5-7.5 7.5L4 11.5zM8 8h.01',
  vink: 'M5 12.5l4.5 4.5L19 7.5',
  omlaag: 'M6 9l6 6 6-6',
  inklappen: 'M5 4h14M8 13l4-4 4 4M12 9v11',
  uitklappen: 'M5 4h14M8 16l4 4 4-4M12 20V9',
  // Like the buttons in Safari on an iPhone.
  deelKnop: 'M12 15V3M8 7l4-4 4 4M8 10H5v11h14V10h-3',
  beginscherm:
    'M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3M12 8.5v7M8.5 12h7',
  geenVerbinding:
    'M3 3l18 18M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5.2-2.7M19 12.9a10 10 0 0 0-3-2M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8A15 15 0 0 0 10.7 5M12 20h.01',
};

@Component({
  selector: 'app-icon',
  template: `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
    <path [attr.d]="path()" />
  </svg>`,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
    svg {
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
})
export class Icon {
  readonly name = input.required<keyof typeof PATHS>();
  protected readonly path = computed(() => PATHS[this.name()]);
}
