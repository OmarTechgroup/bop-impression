/* Partage natif du téléphone (Web Share) avec le PDF en pièce jointe.
 * Le bouton n'apparaît que si le navigateur sait partager des fichiers ; sinon le lien WhatsApp suffit. */
(function () {
  'use strict';
  if (!navigator.canShare || !window.File) return;
  var probe;
  try {
    probe = new File(['x'], 'x.pdf', { type: 'application/pdf' });
  } catch (_e) {
    return;
  }
  if (!navigator.canShare({ files: [probe] })) return;

  document.querySelectorAll('[data-share]').forEach(function (btn) {
    btn.hidden = false;
    btn.addEventListener('click', function () {
      btn.disabled = true;
      fetch(btn.getAttribute('data-url'), { credentials: 'same-origin' })
        .then(function (r) {
          if (!r.ok) throw new Error('PDF indisponible');
          return r.blob();
        })
        .then(function (blob) {
          var file = new File([blob], btn.getAttribute('data-name'), { type: 'application/pdf' });
          return navigator.share({ files: [file], text: btn.getAttribute('data-text') });
        })
        .catch(function () {
          /* partage annulé par l'utilisateur : rien à faire */
        })
        .then(function () {
          btn.disabled = false;
        });
    });
  });
})();
