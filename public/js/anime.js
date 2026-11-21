/* Animations d'interface : apparition des cartes, compteurs des chiffres clés, barres et courbes des
 * graphiques, jauges, anneau de paiement, infobulles des graphiques.
 * Tout démarre quand l'élément devient visible ; rien ne bouge si l'utilisateur a demandé moins d'animations.
 * Le contenu reste lisible sans JavaScript (les valeurs finales sont dans le HTML). */
(function () {
  'use strict';

  var reduit = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var easeOut = function (t) {
    return 1 - Math.pow(1 - t, 3);
  };
  var fmt = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
  var money = function (n) {
    return fmt.format(Math.round(n)).replace(/\s/g, ' ');
  };

  function quandVisible(el, fn) {
    if (!('IntersectionObserver' in window)) return fn();
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) {
            io.disconnect();
            fn();
          }
        });
      },
      { threshold: 0.15 },
    );
    io.observe(el);
  }

  function tween(duree, onFrame, delai) {
    var debut = null;
    function step(ts) {
      if (debut === null) debut = ts;
      var t = Math.min(1, (ts - debut) / duree);
      onFrame(easeOut(t));
      if (t < 1) requestAnimationFrame(step);
    }
    setTimeout(function () {
      requestAnimationFrame(step);
    }, delai || 0);
  }

  // 1. Apparition douce des blocs de la page, en cascade
  function apparitions() {
    var main = document.getElementById('contenu');
    if (!main) return;
    var blocs = main.querySelectorAll(
      ':scope > section, :scope > div > section, :scope > div > div > section, [aria-label="Indicateurs"] > div, :scope > ul > li, :scope > div > ul > li',
    );
    var k = 0;
    blocs.forEach(function (el) {
      if (el.getBoundingClientRect().top > window.innerHeight * 1.2) return; // hors écran : déjà en place
      el.classList.add('apparition');
      el.style.animationDelay = Math.min(k++, 10) * 45 + 'ms';
    });
  }

  var finales = []; // [nœud texte, valeur finale] pour l'impression
  // 2. Compteurs : grands chiffres en police d'affichage (« 2 228 000 », « +1 500 »)
  function compteurs() {
    document.querySelectorAll('#contenu .font-display').forEach(function (el) {
      var noeud = el.firstChild;
      if (!noeud || noeud.nodeType !== 3) return;
      var texte = noeud.nodeValue;
      var m = texte.match(/^(\s*[+−-]?)(\d[\d\s]*\d|\d)(\s*(?:%|F|FCFA)?\s*)$/);
      if (!m) return;
      if (parseFloat(getComputedStyle(el).fontSize) < 19) return; // seulement les chiffres mis en avant
      var cible = Number(m[2].replace(/\D/g, ''));
      if (!cible) return;
      noeud.nodeValue = m[1] + '0' + m[3];
      finales.push([noeud, texte]);
      quandVisible(el, function () {
        tween(900, function (p) {
          noeud.nodeValue = m[1] + money(cible * p) + m[3];
        });
      });
    });
  }

  // 3. Jauges horizontales (style="width: x%")
  function jauges() {
    document.querySelectorAll('#contenu [style*="width:"]').forEach(function (el) {
      if (!/rounded-full/.test(el.className) || !el.parentElement) return;
      var cible = el.style.width;
      el.dataset.largeur = cible;
      el.style.width = '0';
      el.style.transition = 'width 0.9s cubic-bezier(.22,1,.36,1)';
      quandVisible(el.parentElement, function () {
        requestAnimationFrame(function () {
          el.style.width = cible;
        });
      });
    });
  }

  // 4. Anneau « % payé »
  function anneaux() {
    document.querySelectorAll('#contenu [style*="conic-gradient"]').forEach(function (el) {
      var m = el.getAttribute('style').match(/(#[0-9a-f]{3,6}) 0 (\d+)%, (#[0-9a-f]{3,6})/i);
      if (!m) return;
      var cible = Number(m[2]);
      var dessine = function (v) {
        el.style.background = 'conic-gradient(' + m[1] + ' 0 ' + v + '%, ' + m[3] + ' ' + v + '% 100%)';
      };
      dessine(0);
      quandVisible(el, function () {
        tween(1000, function (p) {
          dessine(cible * p);
        });
      });
    });
  }

  // 5. Graphiques SVG : barres qui montent, courbe qui se trace, points qui apparaissent
  function graphiques() {
    document.querySelectorAll('#contenu figure svg[role="img"]').forEach(function (svg) {
      var barres = Array.prototype.filter.call(svg.querySelectorAll('rect'), function (r) {
        return /fill-(brand|accent|navy|sky|success|danger)/.test(r.getAttribute('class') || '');
      });
      var courbes = svg.querySelectorAll('path');
      var points = svg.querySelectorAll('circle');
      // La courbe et ses points laissent passer le survol vers les colonnes
      Array.prototype.forEach.call(courbes, function (c) {
        c.style.pointerEvents = 'none';
      });
      Array.prototype.forEach.call(points, function (c) {
        c.style.pointerEvents = 'none';
      });
      if (!reduit) {
        barres.forEach(function (r) {
          r.style.transformBox = 'fill-box';
          r.style.transformOrigin = 'bottom';
          r.style.transform = 'scaleY(0)';
        });
        courbes.forEach(function (c) {
          var l = c.getTotalLength();
          c.style.strokeDasharray = l;
          c.style.strokeDashoffset = l;
        });
        points.forEach(function (c) {
          c.style.opacity = '0';
        });
      }
      quandVisible(svg, function () {
        if (reduit) return;
        var n = barres.length;
        barres.forEach(function (r, i) {
          r.style.transition =
            'transform 0.7s cubic-bezier(.22,1,.36,1) ' + Math.round((i / Math.max(1, n)) * 450) + 'ms';
          requestAnimationFrame(function () {
            r.style.transform = 'scaleY(1)';
          });
        });
        courbes.forEach(function (c) {
          c.style.transition = 'stroke-dashoffset 1.1s ease-out 0.35s';
          requestAnimationFrame(function () {
            c.style.strokeDashoffset = '0';
          });
        });
        points.forEach(function (c, i) {
          c.style.transition = 'opacity 0.3s ease ' + (900 + i * 25) + 'ms';
          requestAnimationFrame(function () {
            c.style.opacity = '1';
          });
        });
      });
      infobulles(svg);
    });
  }

  // 6. Infobulle au survol (ou au toucher) d'une colonne du graphique
  function infobulles(svg) {
    var groupes = Array.prototype.filter.call(svg.querySelectorAll('g'), function (g) {
      return g.querySelector('title');
    });
    if (!groupes.length) return;
    var bulle = document.createElement('div');
    bulle.className = 'infobulle';
    bulle.setAttribute('role', 'status');
    bulle.hidden = true;
    document.body.appendChild(bulle);
    var montrer = function (g, x, y) {
      var t = g.querySelector('title').textContent;
      var parts = t.split(' : ');
      bulle.innerHTML = '';
      var titre = document.createElement('strong');
      titre.textContent = parts[0];
      bulle.appendChild(titre);
      (parts[1] || '').split(', ').forEach(function (ligne) {
        var d = document.createElement('div');
        d.textContent = ligne.charAt(0).toUpperCase() + ligne.slice(1);
        bulle.appendChild(d);
      });
      bulle.hidden = false;
      var w = bulle.offsetWidth;
      bulle.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x - w / 2)) + 'px';
      bulle.style.top = Math.max(8, y - bulle.offsetHeight - 14) + window.scrollY + 'px';
      groupes.forEach(function (o) {
        o.style.opacity = o === g ? '1' : '0.45';
      });
    };
    var cacher = function () {
      bulle.hidden = true;
      groupes.forEach(function (o) {
        o.style.opacity = '';
      });
    };
    groupes.forEach(function (g) {
      g.style.transition = 'opacity 0.15s';
      g.style.cursor = 'pointer';
      g.addEventListener('pointerenter', function (e) {
        montrer(g, e.clientX, e.clientY);
      });
      g.addEventListener('pointermove', function (e) {
        montrer(g, e.clientX, e.clientY);
      });
    });
    svg.addEventListener('pointerleave', cacher);
    document.addEventListener('scroll', cacher, { passive: true });
  }

  // Impression : tout afficher dans son état final, même ce qui n'a jamais été à l'écran
  window.addEventListener('beforeprint', function () {
    finales.forEach(function (f) {
      f[0].nodeValue = f[1];
    });
    document.querySelectorAll('#contenu [style*="width"]').forEach(function (el) {
      if (el.dataset.largeur) el.style.width = el.dataset.largeur;
    });
    document
      .querySelectorAll('#contenu figure svg rect, #contenu figure svg path, #contenu figure svg circle')
      .forEach(function (el) {
        el.style.transition = 'none';
        el.style.transform = '';
        el.style.strokeDashoffset = '0';
        el.style.opacity = '';
      });
  });

  document.addEventListener('DOMContentLoaded', function () {
    if (!reduit) {
      apparitions();
      compteurs();
      jauges();
      anneaux();
    }
    graphiques();
  });
})();
