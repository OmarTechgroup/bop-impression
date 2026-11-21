/* Bouton « Imprimer » des pages imprimables (pas de script en ligne : CSP). */
document.addEventListener('click', function (event) {
  if (event.target.closest('[data-print]')) window.print();
});
