import { Routes } from '@angular/router';
import { Home } from './home/home';

// New routes go above the catch-all.
export const routes: Routes = [{ path: '**', component: Home }];
