/* Inscription de l'appareil aux notifications push (Firebase Cloud Messaging).
 * Chargé uniquement si Firebase est configuré côté serveur. Le Service Worker /sw.js affiche les messages. */
(function () {
  'use strict';
  var card = document.querySelector('[data-push-card]');
  if (!card || !('serviceWorker' in navigator) || !('Notification' in window) || !('PushManager' in window)) return;
  var config = JSON.parse(card.getAttribute('data-config'));
  var status = card.querySelector('[data-push-status]');
  var button = card.querySelector('[data-push-enable]');
  var SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';

  function load(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  function register() {
    button.disabled = true;
    status.textContent = 'Activation…';
    Promise.all([navigator.serviceWorker.ready, load(SDK + 'firebase-app-compat.js')])
      .then(function (r) {
        return load(SDK + 'firebase-messaging-compat.js').then(function () {
          return r[0];
        });
      })
      .then(function (registration) {
        return Notification.requestPermission().then(function (perm) {
          if (perm !== 'granted') throw new Error('refus');
          if (!window.firebase.apps.length) window.firebase.initializeApp(config);
          return window.firebase
            .messaging()
            .getToken({ vapidKey: config.vapidKey, serviceWorkerRegistration: registration });
        });
      })
      .then(function (token) {
        return window.bopFetch('/notifications/appareils', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: token }),
        });
      })
      .then(function (res) {
        if (!res.ok) throw new Error('serveur');
        status.textContent = 'Notifications activées sur cet appareil.';
        button.hidden = true;
      })
      .catch(function (err) {
        status.textContent =
          err && err.message === 'refus'
            ? 'Notifications refusées : autorisez-les dans les réglages du navigateur.'
            : "Impossible d'activer les notifications pour le moment.";
        button.disabled = false;
      });
  }

  card.hidden = false;
  if (Notification.permission === 'granted')
    status.textContent = 'Autorisées sur cet appareil. Touchez « Activer » pour réinscrire.';
  if (Notification.permission === 'denied') {
    status.textContent = 'Notifications bloquées dans les réglages du navigateur.';
    button.hidden = true;
  }
  button.addEventListener('click', register);
})();
