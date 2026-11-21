// Montants en FCFA : toujours des entiers (le franc CFA n'a pas de centimes).

const formatter = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

/** Convertit une saisie utilisateur ("70 000", "70000,4") en entier FCFA, ou null si invalide. */
function parseFCFA(input) {
  if (input === null || input === undefined) return null;
  const cleaned = String(input)
    .replace(/[\s\u00A0\u202F]/g, '')
    .replace(',', '.');
  if (cleaned === '' || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned));
}

/** Formate un montant : 70000 -> "70 000" (espace fine insécable remplacée par une espace simple). */
function formatAmount(value) {
  const n = Number(value) || 0;
  return formatter.format(Math.round(n)).replace(/[\u00A0\u202F]/g, ' ');
}

function formatFCFA(value) {
  return `${formatAmount(value)} FCFA`;
}

module.exports = { parseFCFA, formatAmount, formatFCFA };
