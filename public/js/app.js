/* Script client commun : Service Worker, installation PWA, état hors ligne. */
(function () {
  'use strict';

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function (err) {
        console.warn('Service Worker non enregistré :', err);
      });
    });
  }

  // Bouton « Installer l'application » (Android / Chrome / Edge).
  var deferredPrompt = null;
  var installButtons = function () {
    return document.querySelectorAll('[data-install-app]');
  };
  window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    deferredPrompt = event;
    installButtons().forEach(function (btn) {
      btn.hidden = false;
    });
  });
  document.addEventListener('click', function (event) {
    var btn = event.target.closest('[data-install-app]');
    if (!btn || !deferredPrompt) return;
    deferredPrompt.prompt();
    deferredPrompt.userChoice.finally(function () {
      deferredPrompt = null;
      installButtons().forEach(function (b) {
        b.hidden = true;
      });
    });
  });
  window.addEventListener('appinstalled', function () {
    installButtons().forEach(function (b) {
      b.hidden = true;
    });
  });

  // Bandeau hors ligne.
  var updateOnline = function () {
    var banner = document.querySelector('[data-offline-banner]');
    if (banner) banner.hidden = navigator.onLine;
  };
  window.addEventListener('online', updateOnline);
  window.addEventListener('offline', updateOnline);
  document.addEventListener('DOMContentLoaded', updateOnline);

  // <select data-reload-param="x"> : recharge la page avec ?x=<valeur> (ex. choix du site).
  document.addEventListener('change', function (event) {
    var select = event.target.closest('select[data-reload-param]');
    if (!select) return;
    var url = new URL(window.location.href);
    url.searchParams.set(select.getAttribute('data-reload-param'), select.value);
    window.location.assign(url.toString());
  });

  // Jeton CSRF pour les appels fetch : window.bopFetch(url, options)
  window.bopFetch = function (url, options) {
    var opts = options || {};
    var meta = document.querySelector('meta[name="csrf-token"]');
    opts.headers = Object.assign({ 'X-CSRF-Token': meta ? meta.content : '' }, opts.headers || {});
    opts.credentials = 'same-origin';
    return fetch(url, opts);
  };
})();
