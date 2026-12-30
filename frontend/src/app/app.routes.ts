import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './account/auth.guard';
import { HouseholdPage } from './account/household';
import { Login } from './account/login';
import { Welcome } from './account/welcome';
import { babyGuard } from './baby/baby.guard';
import { CategoriesPage } from './catalog/categories-page';
import { isBabyOpen, lastList } from './common/storage';
import { ListPage } from './lists/list';
import { Lists } from './lists/lists';
import { StorePage } from './stores/store-page';
import { StoresPage } from './stores/stores-page';
import { TripsPage } from './trips/trips-page';

// New routes go above the catch-all.
export const routes: Routes = [
  { path: 'inloggen', component: Login, canActivate: [guestGuard], title: 'Inloggen · WaterPeijl' },
  { path: 'welkom/:token', component: Welcome, title: 'Welkom · WaterPeijl' },
  {
    path: 'huishouden',
    component: HouseholdPage,
    canActivate: [authGuard],
    title: 'Huishouden · WaterPeijl',
  },
  {
    path: 'categorieen',
    component: CategoriesPage,
    canActivate: [authGuard],
    title: 'Categorieën · WaterPeijl',
  },
  {
    path: 'supermarkten',
    component: StoresPage,
    canActivate: [authGuard],
    title: 'Supermarkten · WaterPeijl',
  },
  {
    path: 'supermarkten/:id',
    component: StorePage,
    canActivate: [authGuard],
    title: 'Supermarkt · WaterPeijl',
  },
  {
    path: 'tochten',
    component: TripsPage,
    canActivate: [authGuard],
    title: 'Boodschappentochten · WaterPeijl',
  },
  { path: 'lijsten', component: Lists, canActivate: [authGuard], title: 'Lijsten · WaterPeijl' },
  { path: 'lijsten/:id', component: ListPage, canActivate: [authGuard], title: 'WaterPeijl' },
  {
    path: 'baby',
    // Kept out of the first download; the service worker fetches it in advance.
    loadComponent: () => import('./baby/baby-page').then((file) => file.BabyPage),
    canActivate: [authGuard, babyGuard],
    title: 'Baby · WaterPeijl',
  },
  {
    path: 'baby/overzicht',
    loadComponent: () => import('./baby/baby-overview').then((file) => file.BabyOverview),
    canActivate: [authGuard, babyGuard],
    title: 'Overzicht · WaterPeijl',
  },
  {
    path: '',
    pathMatch: 'full',
    redirectTo: () => {
      if (isBabyOpen()) return '/baby';
      const id = lastList();
      return id ? `/lijsten/${id}` : '/lijsten';
    },
  },
  { path: '**', redirectTo: '' },
];
