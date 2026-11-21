/* Listes (commandes, devis & factures) : carte « Filtres » repliable et recherche en direct (sans rechargement). */
(function () {
  'use strict';

  var form = document.querySelector('[data-liste-form]');
  if (!form) return;
  var champ = form.querySelector('[data-recherche]');
  var aide = form.querySelector('[data-recherche-aide]');
  var btnFiltres = form.querySelector('[data-toggle-filtres]');
  var panneau = document.getElementById(btnFiltres.getAttribute('aria-controls'));

  // --- Carte « Filtres » ---
  btnFiltres.addEventListener('click', function () {
    var ouvrir = panneau.hidden;
    panneau.hidden = !ouvrir;
    btnFiltres.setAttribute('aria-expanded', ouvrir ? 'true' : 'false');
    if (ouvrir) {
      var premier = panneau.querySelector('select, input');
      if (premier) premier.focus();
    }
  });

  // --- Recherche en direct ---
  var minuterie = null;
  var enCours = null;
  var derniere = champ.value.trim();

  function urlCourante() {
    var params = new URLSearchParams();
    new FormData(form).forEach(function (v, k) {
      if (String(v).trim() !== '') params.set(k, String(v).trim());
    });
    var qs = params.toString();
    return window.location.pathname + (qs ? '?' + qs : '');
  }

  function rafraichir() {
    var url = urlCourante();
    if (enCours) enCours.abort();
    enCours = new AbortController();
    var resultats = document.querySelector('[data-live="resultats"]');
    form.setAttribute('aria-busy', 'true');
    if (resultats) resultats.classList.add('opacity-50');
    fetch(url, { credentials: 'same-origin', signal: enCours.signal, headers: { Accept: 'text/html' } })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        document.querySelectorAll('[data-live]').forEach(function (zone) {
          var neuve = doc.querySelector('[data-live="' + zone.getAttribute('data-live') + '"]');
          if (neuve) zone.innerHTML = neuve.innerHTML;
        });
        window.history.replaceState(null, '', url);
      })
      .catch(function (e) {
        if (e.name !== 'AbortError') window.location.href = url; // repli : rechargement classique
      })
      .finally(function () {
        form.removeAttribute('aria-busy');
        if (resultats) resultats.classList.remove('opacity-50');
      });
  }

  function lancer(immediat) {
    var q = champ.value.trim();
    if (aide) aide.hidden = true;
    champ.removeAttribute('aria-invalid');
    if (q === derniere) return;
    // On attend 2 caractères (ou un champ vidé) avant d'interroger le serveur.
    if (!immediat && q.length === 1) return;
    derniere = q;
    clearTimeout(minuterie);
    if (immediat) rafraichir();
    else minuterie = setTimeout(rafraichir, 350);
  }

  champ.addEventListener('input', function () {
    lancer(false);
  });

  // Bouton « Rechercher » / touche Entrée : on vérifie que le champ n'est pas vide, sans recharger la page.
  form.addEventListener('submit', function (e) {
    if (e.submitter && e.submitter.hasAttribute('data-appliquer')) return; // « Appliquer » des filtres : envoi normal
    e.preventDefault();
    if (!champ.value.trim()) {
      champ.setAttribute('aria-invalid', 'true');
      if (aide) aide.hidden = false;
      champ.focus();
      return;
    }
    derniere = null; // force la recherche même si le texte n'a pas changé
    lancer(true);
  });
})();
