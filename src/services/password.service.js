const crypto = require('crypto');

// Sans caractères ambigus (0/O, 1/l/I) pour une saisie facile sur mobile.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

/** Mot de passe provisoire lisible, ex. « Kp7m-Xr4t-Qa9z ». */
function generateTemporaryPassword() {
  const bytes = crypto.randomBytes(12);
  const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]);
  return [chars.slice(0, 4), chars.slice(4, 8), chars.slice(8, 12)].map((g) => g.join('')).join('-');
}

module.exports = { generateTemporaryPassword };
