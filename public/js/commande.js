/* Saisie de commande : prix selon le type de client, m² (m par défaut), options, totaux en direct.
 * Calculs indicatifs : le serveur recalcule tout à l'enregistrement. */
(function () {
  'use strict';

  var form = document.querySelector('[data-commande-form]');
  if (!form) return;

  var fmt = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
  var money = function (n) {
    return fmt.format(Math.round(n)).replace(/[\u00A0\u202F]/g, ' ');
  };
  var num = function (v) {
    var n = Number(
      String(v == null ? '' : v)
        .replace(/\s/g, '')
        .replace(',', '.'),
    );
    return isFinite(n) ? n : NaN;
  };

  function typeClient() {
    var sel = form.querySelector('[data-client]');
    var opt = sel && sel.options[sel.selectedIndex];
    if (opt && opt.getAttribute('data-type')) return opt.getAttribute('data-type');
    var passage = form.querySelector('[data-type-passage]');
    return passage ? passage.value : 'PARTICULIER';
  }

  var choixOuvert = false;
  function refreshClient() {
    var sel = form.querySelector('[data-client]');
    var passage = form.querySelector('[data-passage]');
    if (passage) passage.hidden = Boolean(sel && sel.value);
    var carte = form.querySelector('[data-client-carte]');
    var choix = form.querySelector('[data-client-choix]');
    var opt = sel && sel.options[sel.selectedIndex];
    if (carte && choix) {
      var avecClient = Boolean(sel.value);
      carte.hidden = !avecClient || choixOuvert;
      choix.hidden = avecClient && !choixOuvert;
      if (avecClient) {
        var revendeur = opt.getAttribute('data-type') === 'REVENDEUR';
        carte.querySelector('[data-client-nom]').textContent = opt.getAttribute('data-nom');
        carte.querySelector('[data-client-initiales]').textContent = opt.getAttribute('data-initiales');
        carte.querySelector('[data-client-tarif]').textContent = revendeur
          ? 'Revendeur · tarif revendeur appliqué'
          : 'Client · tarif client appliqué';
      }
    }
    var tarif = form.querySelector('[data-tarif]');
    if (tarif) tarif.textContent = typeClient() === 'REVENDEUR' ? 'Tarif revendeur appliqué' : 'Tarif client appliqué';
  }

  function infoVariante(row) {
    var sel = row.querySelector('[data-variante]');
    var opt = sel.options[sel.selectedIndex];
    if (!sel.value) return null;
    if (sel.value === 'libre') {
      var mode = row.querySelector('[data-mode-libre]').value;
      return { libre: true, mode: mode, unite: mode === 'M2' ? 'm²' : 'unité', prix: null, options: [] };
    }
    var t = typeClient() === 'REVENDEUR' ? 'data-prix-r' : 'data-prix-p';
    var options;
    try {
      options = JSON.parse(opt.getAttribute('data-options') || '[]');
    } catch (_e) {
      options = [];
    }
    return {
      libre: false,
      mode: opt.getAttribute('data-mode'),
      unite: opt.getAttribute('data-unite'),
      prix: Number(opt.getAttribute(t)),
      options: options,
    };
  }

  function renderOptions(row, info) {
    var box = row.querySelector('[data-options]');
    var name = row.querySelector('[data-options-name]').value;
    var key = info ? row.querySelector('[data-variante]').value + ':' + typeClient() : '';
    if (box.getAttribute('data-key') === key) return;
    var checked = (
      box.getAttribute('data-key') ? [] : (row.getAttribute('data-selected-options') || '').split(',')
    ).concat(
      Array.prototype.map.call(box.querySelectorAll('input:checked'), function (i) {
        return i.value;
      }),
    );
    box.innerHTML = '';
    box.setAttribute('data-key', key);
    if (!info) return;
    info.options.forEach(function (o) {
      var label = document.createElement('label');
      label.className =
        'flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-line px-3 text-sm font-semibold has-checked:border-brand has-checked:bg-brand-50';
      var input = document.createElement('input');
      input.type = 'checkbox';
      input.name = name;
      input.value = o.id;
      input.className = 'size-4 accent-brand';
      input.checked = checked.indexOf(String(o.id)) !== -1;
      var sup = o.supplement[typeClient()] != null ? o.supplement[typeClient()] : o.supplement.PARTICULIER;
      input.setAttribute('data-supplement', sup);
      label.appendChild(input);
      label.appendChild(document.createTextNode(o.libelle + ' +' + money(sup)));
      box.appendChild(label);
    });
  }

  function computeRow(row) {
    var info = infoVariante(row);
    row.querySelector('[data-libre]').hidden = !(info && info.libre);
    var isM2 = info && info.mode === 'M2';
    row.querySelector('[data-m2]').hidden = !isM2;
    var u = (row.querySelector('[data-unite-mesure]:checked') || {}).value || 'm';
    row.querySelectorAll('[data-u]').forEach(function (el) {
      el.textContent = u;
    });
    renderOptions(row, info);

    var prixInput = row.querySelector('[data-prix]');
    var baseEl = row.querySelector('[data-base]');
    var unitLabel = info ? (isM2 ? 'au m²' : info.mode === 'LOT' ? 'par ' + info.unite : 'par ' + info.unite) : '';
    row.querySelector('[data-label-prix]').textContent = 'Prix ' + unitLabel;
    row.querySelector('[data-label-quantite]').textContent = isM2
      ? 'Exemplaires'
      : info && info.mode === 'LOT'
        ? 'Nombre de lots'
        : 'Quantité';
    if (info && info.prix != null) {
      prixInput.placeholder = money(info.prix);
      baseEl.textContent = '(base ' + money(info.prix) + ')';
    } else {
      prixInput.placeholder = info && info.libre ? 'Obligatoire' : '';
      baseEl.textContent = '';
    }

    var detail = row.querySelector('[data-detail]');
    var totalEl = row.querySelector('[data-total]');
    if (!info) {
      detail.textContent = '—';
      totalEl.textContent = '0';
      return 0;
    }
    var qte = num(row.querySelector('[data-quantite]').value);
    var prix = prixInput.value.trim() === '' ? info.prix : num(prixInput.value);
    var supplements = 0;
    row.querySelectorAll('[data-options] input:checked').forEach(function (i) {
      supplements += Number(i.getAttribute('data-supplement')) || 0;
    });
    if (!(qte > 0) || !(prix >= 0)) {
      detail.textContent = 'Quantité ou prix à compléter';
      totalEl.textContent = '0';
      return 0;
    }
    var total;
    if (isM2) {
      var unite = (row.querySelector('[data-unite-mesure]:checked') || {}).value === 'cm' ? 0.01 : 1;
      var l = num(row.querySelector('[data-largeur]').value) * unite;
      var h = num(row.querySelector('[data-hauteur]').value) * unite;
      if (!(l > 0) || !(h > 0)) {
        detail.textContent = 'Largeur et hauteur à saisir';
        totalEl.textContent = '0';
        return 0;
      }
      var surface = Math.round(l * h * 10000) / 10000;
      var apercu = row.querySelector('[data-apercu]');
      if (apercu) {
        var cote = Math.max(l, h, 0.01);
        apercu.style.width = Math.max(8, Math.round((70 * l) / cote)) + 'px';
        apercu.style.height = Math.max(8, Math.round((54 * h) / cote)) + 'px';
      }
      total = Math.round(surface * qte * prix) + Math.round(supplements * qte);
      detail.textContent = String(surface).replace('.', ',') + ' m² × ' + qte + ' × ' + money(prix);
    } else {
      total = Math.round(qte * prix) + Math.round(supplements * qte);
      detail.textContent = qte + ' × ' + money(prix + supplements);
    }
    totalEl.textContent = money(total);
    return total;
  }

  function computeAll() {
    refreshClient();
    var sum = 0;
    form.querySelectorAll('[data-ligne]').forEach(function (row) {
      sum += computeRow(row);
    });
    form.querySelector('[data-grand-total]').textContent = money(sum);
    var acompteInput = form.querySelector('[data-acompte]');
    var acompte = acompteInput ? num(acompteInput.value) || 0 : 0;
    var resteEl = form.querySelector('[data-reste]');
    if (resteEl) resteEl.textContent = money(acompteInput ? Math.max(0, sum - acompte) : sum);
  }

  // ---- Assistant en étapes : une seule étape visible ; vert = faite, bleu = en cours, gris = à venir ----
  var panneaux = form.querySelectorAll('[data-panneau]');
  var DERNIERE = panneaux.length - 1;
  var etape = Math.min(DERNIERE, Number(form.getAttribute('data-etape-initiale')) || 0);
  var atteinte = form.getAttribute('data-edition') === '1' ? DERNIERE : etape; // en modification : toutes les étapes accessibles
  var erreurEtape = form.querySelector('[data-etape-erreur]');
  var btnPrec = form.querySelector('[data-prec]');
  var btnSuiv = form.querySelector('[data-suiv]');
  var btnValider = form.querySelector('[data-valider]');

  function signaler(message, champ) {
    erreurEtape.textContent = message;
    erreurEtape.hidden = !message;
    if (champ) (champ.comboInput || champ).focus();
  }

  // Contrôle léger avant de passer à l'étape suivante (le serveur revalide tout).
  function etapeValide(k) {
    if (k === 1) {
      var lignes = form.querySelectorAll('[data-ligne]');
      for (var i = 0; i < lignes.length; i++) {
        var sel = lignes[i].querySelector('[data-variante]');
        if (!sel.value) {
          signaler('Choisissez un article pour chaque ligne (ou retirez la ligne vide).', sel);
          return false;
        }
        if (sel.value === 'libre' && !lignes[i].querySelector('[name$="[designation]"]').value.trim()) {
          signaler('Saisissez la désignation de la ligne libre.', lignes[i].querySelector('[name$="[designation]"]'));
          return false;
        }
      }
    }
    signaler('');
    return true;
  }

  function afficherEtape(k, focus) {
    etape = Math.max(0, Math.min(DERNIERE, k));
    atteinte = Math.max(atteinte, etape);
    panneaux.forEach(function (p) {
      p.hidden = Number(p.getAttribute('data-panneau')) !== etape;
    });
    btnPrec.hidden = etape === 0;
    btnSuiv.hidden = etape === DERNIERE;
    btnValider.hidden = etape !== DERNIERE;
    document.querySelectorAll('[data-etape]').forEach(function (li) {
      var n = Number(li.getAttribute('data-etape'));
      var etat = n < etape ? 'fait' : n === etape ? 'cours' : 'avenir';
      li.className = { fait: 'text-success', cours: 'text-brand', avenir: 'text-slate-500' }[etat];
      li.querySelector('span').className =
        'h-1 w-full rounded-full ' + { fait: 'bg-success', cours: 'bg-brand', avenir: 'bg-line' }[etat];
      li.querySelector('[data-aller]').disabled = n > atteinte || n === etape;
      if (etat === 'cours') li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
    });
    if (focus) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      var premier = panneaux[etape].querySelector(
        'input:not([type=hidden]):not([hidden]), select:not([hidden]), textarea',
      );
      if (premier && !(premier.closest('[hidden]') || premier.value)) premier.focus({ preventScroll: true });
    }
  }

  function suivant() {
    if (etapeValide(etape)) afficherEtape(etape + 1, true);
  }

  btnSuiv.addEventListener('click', suivant);
  btnPrec.addEventListener('click', function () {
    signaler('');
    afficherEtape(etape - 1, true);
  });
  document.querySelectorAll('[data-aller]').forEach(function (b) {
    b.addEventListener('click', function () {
      var k = Number(b.getAttribute('data-aller'));
      if (k < etape || etapeValide(etape)) afficherEtape(k, true);
    });
  });
  // Entrée dans un champ avant la dernière étape : on avance au lieu d'envoyer le formulaire.
  form.addEventListener('submit', function (event) {
    if (etape < DERNIERE) {
      event.preventDefault();
      suivant();
      return;
    }
    for (var k = 0; k < DERNIERE; k++) {
      if (!etapeValide(k)) {
        event.preventDefault();
        afficherEtape(k, false);
        etapeValide(k);
        return;
      }
    }
  });
  afficherEtape(etape, false);

  form.addEventListener('input', computeAll);
  form.addEventListener('change', function (event) {
    if (event.target.matches('[data-client]')) choixOuvert = false;
    computeAll();
  });
  form.addEventListener('click', function (event) {
    var pas = event.target.closest('[data-qte-step]');
    if (pas) {
      var q = pas.parentElement.querySelector('[data-quantite]');
      q.value = Math.max(1, (parseInt(q.value, 10) || 0) + Number(pas.getAttribute('data-qte-step')));
      computeAll();
      return;
    }
    if (event.target.closest('[data-client-changer]')) {
      choixOuvert = true;
      computeAll();
      var choixClient = form.querySelector('[data-client]');
      (choixClient.comboInput || choixClient).focus();
      return;
    }
    var btn = event.target.closest('[data-remove-row]');
    if (!btn) return;
    var rows = form.querySelectorAll('[data-ligne]');
    if (rows.length > 1) btn.closest('[data-ligne]').remove();
    computeAll();
  });
  // Nouvelle ligne ajoutée par rows.js
  new MutationObserver(computeAll).observe(form.querySelector('[data-container]'), { childList: true });
  computeAll();
})();
