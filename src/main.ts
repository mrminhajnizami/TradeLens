import { importProvidersFrom, isDevMode } from '@angular/core';
import { LucideAngularModule } from 'lucide-angular';
import { icons } from './app/icons';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding, withHashLocation } from '@angular/router';
import { App } from './app/app';
import { routes } from './app/routes';
import { provideServiceWorker } from '@angular/service-worker';

const repositoryHost = new URL(document.baseURI).pathname !== '/';

bootstrapApplication(App, {
  providers: [
    importProvidersFrom(LucideAngularModule.pick(icons)),
    provideRouter(routes, withComponentInputBinding(), ...(repositoryHost ? [withHashLocation()] : [])),
    provideServiceWorker('ngsw-worker.js', {enabled:!isDevMode(),registrationStrategy:'registerWhenStable:5000'}),
  ],
}).catch(console.error);
