/* Lignes dynamiques (data-rows / data-add-row / <template data-template>) et cases auto-soumises. */
(function () {
  'use strict';

  document.addEventListener('click', function (event) {
    var btn = event.target.closest('[data-add-row]');
    if (!btn) return;
    var section = btn.closest('[data-rows]');
    var container = section.querySelector('[data-container]');
    var template = section.querySelector('template[data-template]');
    // Index unique pour ne pas écraser une ligne existante.
    var index = 'n' + Date.now().toString(36);
    var html = template.innerHTML.replace(/__i__/g, index);
    container.insertAdjacentHTML('beforeend', html);
    var first = container.lastElementChild && container.lastElementChild.querySelector('input:not([type=hidden])');
    if (first) first.focus();
  });

  document.addEventListener('change', function (event) {
    var box = event.target.closest('[data-autosubmit]');
    if (box && box.form) box.form.submit();
    var retire = event.target.matches('input[name$="[retirer]"]') ? event.target : null;
    if (retire) {
      var row = retire.closest('[data-row]');
      row.classList.toggle('opacity-60', retire.checked);
      row.classList.toggle('border-dashed', retire.checked);
    }
  });
})();
