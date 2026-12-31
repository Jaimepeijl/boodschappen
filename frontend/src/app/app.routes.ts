import { Routes } from '@angular/router';
import { AccountPage } from './account/account-page';
import { authGuard, guestGuard } from './account/auth.guard';
import { HouseholdPage } from './account/household';
import { Login } from './account/login';
import { ShoppingPage } from './account/shopping-page';
import { Welcome } from './account/welcome';
import { BabySettings } from './baby/baby-settings';
import { babyGuard } from './baby/baby.guard';
import { CategoriesPage } from './catalog/categories-page';
import { PageData } from './common/current-page';
import { startUrl } from './common/storage';
import { ListPage } from './lists/list';
import { Lists } from './lists/lists';
import { StorePage } from './stores/store-page';
import { StoresPage } from './stores/stores-page';
import { TripsPage } from './trips/trips-page';

// New routes go above the catch-all, with the topic or the part they belong to.
export const routes: Routes = [
  { path: 'inloggen', component: Login, canActivate: [guestGuard], title: 'Inloggen · WaterPeijl' },
  { path: 'welkom/:token', component: Welcome, title: 'Welkom · WaterPeijl' },
  {
    path: 'instellingen',
    component: AccountPage,
    canActivate: [authGuard],
    data: { topic: 'ik' } satisfies PageData,
    title: 'Jouw instellingen · WaterPeijl',
  },
  {
    path: 'huishouden',
    component: HouseholdPage,
    canActivate: [authGuard],
    data: { topic: 'huishouden' } satisfies PageData,
    title: 'Huishouden · WaterPeijl',
  },
  {
    path: 'baby-instellingen',
    component: BabySettings,
    canActivate: [authGuard],
    data: { topic: 'baby' } satisfies PageData,
    title: 'Baby instellen · WaterPeijl',
  },
  {
    path: 'winkelen',
    component: ShoppingPage,
    canActivate: [authGuard],
    data: { topic: 'winkelen' } satisfies PageData,
    title: 'Winkelen · WaterPeijl',
  },
  {
    // The same page as /tochten, as part of the settings.
    path: 'winkelen/tochten',
    component: TripsPage,
    canActivate: [authGuard],
    data: { topic: 'winkelen' } satisfies PageData,
    title: 'Boodschappentochten · WaterPeijl',
  },
  {
    path: 'winkelen/statistieken',
    loadComponent: () => import('./statistics/statistics-page').then((file) => file.StatisticsPage),
    canActivate: [authGuard],
    data: { topic: 'winkelen' } satisfies PageData,
    title: 'Statistieken · WaterPeijl',
  },
  {
    path: 'categorieen',
    component: CategoriesPage,
    canActivate: [authGuard],
    data: { topic: 'winkelen' } satisfies PageData,
    title: 'Categorieën · WaterPeijl',
  },
  {
    path: 'supermarkten',
    component: StoresPage,
    canActivate: [authGuard],
    data: { topic: 'winkelen' } satisfies PageData,
    title: 'Supermarkten · WaterPeijl',
  },
  {
    path: 'supermarkten/:id',
    component: StorePage,
    canActivate: [authGuard],
    data: { topic: 'winkelen' } satisfies PageData,
    title: 'Supermarkt · WaterPeijl',
  },
  {
    path: 'tochten',
    component: TripsPage,
    canActivate: [authGuard],
    data: { part: 'boodschappen' } satisfies PageData,
    title: 'Boodschappentochten · WaterPeijl',
  },
  {
    path: 'lijsten',
    component: Lists,
    canActivate: [authGuard],
    data: { part: 'boodschappen' } satisfies PageData,
    title: 'Lijsten · WaterPeijl',
  },
  {
    path: 'lijsten/:id',
    component: ListPage,
    canActivate: [authGuard],
    data: { part: 'boodschappen' } satisfies PageData,
    title: 'WaterPeijl',
  },
  {
    path: 'baby',
    // Kept out of the first download; the service worker fetches it in advance.
    loadComponent: () => import('./baby/baby-page').then((file) => file.BabyPage),
    canActivate: [authGuard, babyGuard],
    data: { part: 'baby' } satisfies PageData,
    title: 'Baby · WaterPeijl',
  },
  {
    path: 'baby/overzicht',
    loadComponent: () => import('./baby/baby-overview').then((file) => file.BabyOverview),
    canActivate: [authGuard, babyGuard],
    data: { part: 'baby' } satisfies PageData,
    title: 'Overzicht · WaterPeijl',
  },
  {
    path: '',
    pathMatch: 'full',
    redirectTo: () => startUrl(),
  },
  { path: '**', redirectTo: '' },
];
