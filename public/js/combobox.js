/* Liste déroulante avec recherche : <select data-combobox data-placeholder="…">.
 * Le <select> d'origine reste dans le formulaire (caché) : c'est lui qui est envoyé, et il émet
 * l'événement « change » habituel. Les lignes ajoutées plus tard sont prises en charge automatiquement. */
(function () {
  'use strict';

  var MAX = 80;
  var norm = function (s) {
    return String(s || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .trim();
  };
  var uid = 0;

  function enhance(sel) {
    if (sel.comboInput) return;
    uid += 1;
    var listId = 'combo-liste-' + uid;

    var options = Array.prototype.filter.call(sel.options, function (o) {
      return !o.hasAttribute('data-combo-masque');
    });
    var items = options.map(function (o) {
      var groupe = o.parentElement && o.parentElement.tagName === 'OPTGROUP' ? o.parentElement.label : '';
      return {
        value: o.value,
        text: o.textContent.trim(),
        groupe: groupe,
        cle: norm(o.textContent + ' ' + groupe + ' ' + (o.getAttribute('data-search') || '')),
      };
    });

    var wrap = document.createElement('div');
    wrap.className = 'relative';
    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel);

    var input = document.createElement('input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', listId);
    input.placeholder = sel.getAttribute('data-placeholder') || 'Rechercher…';
    input.className = sel.className + ' w-full pr-10';
    if (sel.id) {
      input.id = sel.id;
      sel.id = sel.id + '-natif';
    }
    wrap.insertBefore(input, sel);

    var chevron = document.createElement('span');
    chevron.setAttribute('aria-hidden', 'true');
    chevron.className =
      'pointer-events-none absolute top-1/2 right-3.5 size-2.5 -translate-y-3/4 rotate-45 border-r-2 border-b-2 border-muted';
    wrap.appendChild(chevron);

    var list = document.createElement('ul');
    list.id = listId;
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    list.className =
      'absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-line bg-white py-1 shadow-raised';
    wrap.appendChild(list);

    sel.hidden = true;
    sel.tabIndex = -1;
    sel.comboInput = input;

    var visibles = [];
    var actif = -1;

    function texteChoisi() {
      var o = sel.options[sel.selectedIndex];
      return o && o.value ? o.textContent.trim() : '';
    }

    function marquer() {
      Array.prototype.forEach.call(list.querySelectorAll('[role=option]'), function (li, k) {
        var on = k === actif;
        li.setAttribute('aria-selected', on ? 'true' : 'false');
        li.classList.toggle('bg-brand-50', on);
        if (on) {
          input.setAttribute('aria-activedescendant', li.id);
          li.scrollIntoView({ block: 'nearest' });
        }
      });
      if (actif < 0) input.removeAttribute('aria-activedescendant');
    }

    function rendre() {
      var q = norm(input.value);
      if (q === norm(texteChoisi())) q = '';
      var mots = q.split(/\s+/).filter(Boolean);
      visibles = items
        .filter(function (it) {
          return mots.every(function (m) {
            return it.cle.indexOf(m) !== -1;
          });
        })
        .slice(0, MAX);
      list.innerHTML = '';
      var groupe = null;
      visibles.forEach(function (it, k) {
        if (it.groupe && it.groupe !== groupe) {
          groupe = it.groupe;
          var h = document.createElement('li');
          h.setAttribute('role', 'presentation');
          h.className = 'px-3 pt-2.5 pb-1 text-[11px] font-bold tracking-wide text-muted uppercase';
          h.textContent = groupe;
          list.appendChild(h);
        }
        var li = document.createElement('li');
        li.id = listId + '-' + k;
        li.setAttribute('role', 'option');
        li.className =
          'flex min-h-11 cursor-pointer items-center px-3 text-sm hover:bg-canvas' +
          (it.value === sel.value ? ' font-bold text-brand' : '') +
          (it.value === '' || it.value === 'libre' ? ' italic' : '');
        li.textContent = it.text;
        li.addEventListener('mousedown', function (e) {
          e.preventDefault(); // garde le focus dans le champ
        });
        li.addEventListener('click', function () {
          choisir(it);
        });
        list.appendChild(li);
      });
      if (!visibles.length) {
        var vide = document.createElement('li');
        vide.className = 'px-3 py-3 text-sm text-muted';
        vide.textContent = 'Aucun résultat';
        list.appendChild(vide);
      }
      actif = visibles.length ? 0 : -1;
      marquer();
    }

    function ouvrir() {
      if (!list.hidden) return;
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      rendre();
    }
    function fermer(restaurer) {
      list.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      if (restaurer) input.value = texteChoisi();
    }
    function choisir(it) {
      var change = sel.value !== it.value;
      sel.value = it.value;
      input.value = texteChoisi();
      fermer(false);
      if (change) sel.dispatchEvent(new Event('change', { bubbles: true }));
    }

    input.value = texteChoisi();
    // Le focus seul (clavier, passage d'étape) n'ouvre pas la liste : clic, saisie ou flèche ↓.
    input.addEventListener('focus', function () {
      input.select();
    });
    input.addEventListener('click', ouvrir);
    input.addEventListener('input', function () {
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      rendre();
    });
    input.addEventListener('blur', function () {
      fermer(true);
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (list.hidden) return ouvrir();
        if (!visibles.length) return;
        actif = (actif + (e.key === 'ArrowDown' ? 1 : -1) + visibles.length) % visibles.length;
        marquer();
      } else if (e.key === 'Enter') {
        if (!list.hidden) {
          e.preventDefault();
          if (visibles[actif]) choisir(visibles[actif]);
        }
      } else if (e.key === 'Escape') {
        if (!list.hidden) {
          e.preventDefault();
          fermer(true);
        }
      }
    });
  }

  function scanner(racine) {
    racine.querySelectorAll('select[data-combobox]').forEach(enhance);
  }

  scanner(document);
  new MutationObserver(function (mutations) {
    mutations.forEach(function (m) {
      m.addedNodes.forEach(function (n) {
        if (n.nodeType !== 1) return;
        if (n.matches('select[data-combobox]')) enhance(n);
        else scanner(n);
      });
    });
  }).observe(document.body, { childList: true, subtree: true });
})();
