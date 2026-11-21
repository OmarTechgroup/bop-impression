/* Rapports : navigation dans les histogrammes (clic sur une colonne, boutons ‹ ›, flèches du clavier). */
(function () {
  'use strict';

  document.querySelectorAll('[data-barres]').forEach(function (root) {
    var barres = Array.prototype.slice.call(root.querySelectorAll('[data-barre]'));
    if (!barres.length) return;
    var champ = function (nom) {
      return root.querySelector('[data-barres-' + nom + ']');
    };
    var courant = 0;

    function choisir(i, focus) {
      courant = (i + barres.length) % barres.length;
      var b = barres[courant];
      barres.forEach(function (x, k) {
        x.setAttribute('aria-pressed', k === courant ? 'true' : 'false');
      });
      champ('label').textContent = b.dataset.label;
      champ('montant').textContent = b.dataset.montant;
      champ('montant').classList.toggle('text-danger', !!b.dataset.negatif);
      champ('montant').classList.toggle('text-ink', !b.dataset.negatif);
      champ('sub').textContent = b.dataset.sub;
      champ('part').textContent = b.dataset.part;
      champ('pos').textContent = String(courant + 1);
      b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      if (focus) b.focus();
    }

    barres.forEach(function (b, i) {
      b.addEventListener('click', function () {
        choisir(i);
      });
      b.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          choisir(courant + 1, true);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          choisir(courant - 1, true);
        }
      });
    });
    champ('prec').addEventListener('click', function () {
      choisir(courant - 1);
    });
    champ('suiv').addEventListener('click', function () {
      choisir(courant + 1);
    });
  });
})();
