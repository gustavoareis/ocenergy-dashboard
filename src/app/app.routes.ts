import { Routes } from '@angular/router';
import { CceePage } from './features/ccee/ccee-page';
import { RealtimePage } from './features/realtime/realtime-page';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'ccee' },
  { path: 'ccee', component: CceePage, title: 'Histórico CCEE | OC Energy' },
  { path: 'tempo-real', component: RealtimePage, title: 'Tempo real | OC Energy' },
  { path: '**', redirectTo: 'ccee' },
];
