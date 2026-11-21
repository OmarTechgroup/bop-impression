/* Écran de paiement : montants rapides et libellé du bouton « Encaisser X F en <mode> ».
 * Indicatif : le serveur contrôle le montant (pas plus que le reste à payer). */
(function () {
  'use strict';

  var fmt = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
  var money = function (n) {
    return fmt.format(Math.round(n)).replace(/\s/g, ' ');
  };
  var toInt = function (v) {
    var n = parseInt(String(v || '').replace(/[^\d]/g, ''), 10);
    return isNaN(n) ? 0 : n;
  };

  document.addEventListener('DOMContentLoaded', function () {
    var form = document.querySelector('[data-paiement-form]');
    if (!form) return;
    var input = form.querySelector('[data-montant]');
    var montantTxt = document.querySelector('[data-montant-txt]');
    var modeTxt = document.querySelector('[data-mode-txt]');
    var bouton = document.querySelector('[data-encaisser]');
    var reste = Number(form.getAttribute('data-reste'));

    function refresh() {
      var m = toInt(input.value);
      if (montantTxt) montantTxt.textContent = money(m);
      var mode = form.querySelector('input[name="modePaiementId"]:checked');
      if (modeTxt && mode) modeTxt.textContent = mode.getAttribute('data-libelle');
      if (bouton) bouton.disabled = m <= 0 || m > reste;
    }

    form.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-rapide]');
      if (!btn) return;
      input.value = btn.getAttribute('data-rapide');
      refresh();
    });
    form.addEventListener('input', refresh);
    form.addEventListener('change', refresh);
    refresh();
  });
})();
