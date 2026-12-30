import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './account/auth.guard';
import { HouseholdPage } from './account/household';
import { Login } from './account/login';
import { Welcome } from './account/welcome';
import { CategoriesPage } from './catalog/categories-page';
import { lastList } from './common/storage';
import { ListPage } from './lists/list';
import { Lists } from './lists/lists';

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
  { path: 'lijsten', component: Lists, canActivate: [authGuard], title: 'Lijsten · WaterPeijl' },
  { path: 'lijsten/:id', component: ListPage, canActivate: [authGuard], title: 'WaterPeijl' },
  {
    path: '',
    pathMatch: 'full',
    redirectTo: () => {
      const id = lastList();
      return id ? `/lijsten/${id}` : '/lijsten';
    },
  },
  { path: '**', redirectTo: '' },
];
