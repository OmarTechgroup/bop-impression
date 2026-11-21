/* Écrans de caisse : comptage par coupure, écart en direct, formulaire de mouvement.
 * Les calculs affichés ici sont indicatifs : le serveur recalcule tout. */
(function () {
  'use strict';

  var fmt = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
  var money = function (n) {
    return fmt.format(Math.round(n)).replace(/[\u00A0\u202F]/g, ' ');
  };
  var toInt = function (v) {
    var n = parseInt(String(v || '').replace(/[^\d-]/g, ''), 10);
    return isNaN(n) ? 0 : n;
  };

  function setupComptage(root) {
    var panels = {
      comptage: root.querySelector('[data-panel="comptage"]'),
      global: root.querySelector('[data-panel="global"]'),
    };
    var globalInput = root.querySelector('[data-panel="global"] input');
    var totalEl = root.querySelector('[data-total]');
    var mode = function () {
      var checked = root.querySelector('[data-saisie]:checked');
      return checked ? checked.value : 'comptage';
    };

    function total() {
      if (mode() === 'global') return toInt(globalInput && globalInput.value);
      var sum = 0;
      root.querySelectorAll('[data-coupure]').forEach(function (input) {
        var q = Math.max(0, toInt(input.value));
        var sub = q * Number(input.getAttribute('data-coupure'));
        var row = input.closest('[data-row]');
        var subEl = row && row.querySelector('[data-subtotal]');
        if (subEl) subEl.textContent = q ? money(sub) : '0';
        sum += sub;
      });
      return sum;
    }

    function refresh() {
      var t = total();
      if (totalEl) totalEl.textContent = money(t);
      document.dispatchEvent(new CustomEvent('comptage:total', { detail: t }));
    }

    root.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-step]');
      if (!btn) return;
      var input = btn.parentElement.querySelector('[data-coupure]');
      input.value = Math.max(0, toInt(input.value) + Number(btn.getAttribute('data-step'))) || '';
      refresh();
    });
    root.addEventListener('input', refresh);
    root.querySelectorAll('[data-saisie]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        panels.comptage.hidden = mode() !== 'comptage';
        panels.global.hidden = mode() !== 'global';
        refresh();
      });
    });
    refresh();
  }

  // Écart en direct à la clôture.
  function setupEcart() {
    var box = document.querySelector('[data-ecart-box]');
    if (!box) return;
    var theorique = Number(box.getAttribute('data-theorique'));
    var seuil = Number(box.getAttribute('data-seuil'));
    var valueEl = box.querySelector('[data-ecart]');
    var labelEl = box.querySelector('[data-ecart-label]');
    var justif = document.querySelector('[data-justification]');
    var fond = document.querySelector('[data-fond-laisse]');
    var compteEl = document.querySelector('[data-compte]');
    var rappel = document.querySelector('[data-fond-rappel]');
    if (fond && rappel) {
      fond.addEventListener('input', function () {
        rappel.textContent = money(toInt(fond.value));
      });
    }
    document.addEventListener('comptage:total', function (event) {
      if (compteEl) compteEl.textContent = money(event.detail);
      var ecart = event.detail - theorique;
      valueEl.textContent = (ecart > 0 ? '+' : '') + money(ecart) + ' F';
      var hors = Math.abs(ecart) > seuil;
      box.className = box.className.replace(/\b(bg|text)-(success|danger|warn)[-\w]*/g, '').trim();
      box.classList.add(ecart === 0 ? 'bg-success-50' : hors ? 'bg-danger-50' : 'bg-warn-50');
      box.classList.add(ecart === 0 ? 'text-success' : hors ? 'text-danger' : 'text-warn-ink');
      labelEl.textContent = ecart === 0 ? 'Caisse juste' : hors ? 'Écart hors seuil' : 'Écart dans le seuil';
      if (justif) {
        justif.hidden = !hors;
        var area = justif.querySelector('textarea');
        if (area) area.required = hors;
      }
      if (fond) fond.max = event.detail;
    });
  }

  // Formulaire de mouvement : le mode n'est proposé que pour les types qui l'acceptent.
  function setupMouvement() {
    var form = document.querySelector('[data-mouvement-form]');
    if (!form) return;
    var modeField = form.querySelector('[data-mode-field]');
    var motifLabel = form.querySelector('[data-motif-label]');
    var update = function () {
      var checked = form.querySelector('input[name="type"]:checked');
      var type = checked ? checked.value : 'ENCAISSEMENT';
      var especesOnly = type === 'APPORT' || type === 'RETRAIT';
      modeField.hidden = especesOnly;
      if (motifLabel) motifLabel.textContent = type === 'ENCAISSEMENT' ? 'Motif (facultatif)' : 'Motif (obligatoire)';
    };
    form.addEventListener('change', update);
    update();
  }

  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('[data-comptage]').forEach(setupComptage);
    setupEcart();
    setupMouvement();
    // Re-déclenche le calcul une fois les écouteurs d'écart posés.
    document.querySelectorAll('[data-comptage] input').forEach(function (i) {
      i.dispatchEvent(new Event('input', { bubbles: true }));
    });
  });
})();
