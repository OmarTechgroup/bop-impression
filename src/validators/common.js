const { z } = require('zod');
const { parseFCFA } = require('../utils/money');

const required = (label, max = 255) =>
  z
    .string({ error: `${label} est obligatoire` })
    .trim()
    .min(1, `${label} est obligatoire`)
    .max(max, `${max} caractères maximum`);

const optionalText = (max = 255) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères maximum`)
    .optional()
    .transform((v) => (v ? v : null));

// Case décochée = champ absent du formulaire : doit rester optionnel.
const checkbox = () =>
  z
    .any()
    .optional()
    .transform((v) => v === true || ['on', '1', 'true'].includes(String(v)));

const optionalEmail = () =>
  z
    .string()
    .trim()
    .toLowerCase()
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || z.email().safeParse(v).success, 'Adresse e-mail invalide');

/** Téléphone : espaces retirés, 7 à 15 chiffres, « + » initial accepté. */
const normalizePhone = (v) => (v ? String(v).replace(/[\s.-]/g, '') : '');
const optionalPhone = () =>
  z
    .string()
    .optional()
    .transform((v) => normalizePhone(v) || null)
    .refine((v) => v === null || /^\+?\d{7,15}$/.test(v), 'Numéro de téléphone invalide');

/** Montant FCFA (entier ≥ 0) ; vide = 0. */
const amount = (label) =>
  z
    .any()
    .optional()
    .transform((v, ctx) => {
      if (v === undefined || v === null || String(v).trim() === '') return 0;
      const n = parseFCFA(v);
      if (n === null || n < 0) {
        ctx.addIssue({ code: 'custom', message: `${label} : montant invalide` });
        return z.NEVER;
      }
      return n;
    });

const optionalId = () =>
  z
    .any()
    .optional()
    .transform((v) => {
      const n = Number.parseInt(v, 10);
      return Number.isInteger(n) && n > 0 ? n : null;
    });

/** Liste d'identifiants issue de cases à cocher (valeur unique ou tableau). */
const idList = () =>
  z
    .any()
    .optional()
    .transform((v) => {
      const arr = v === undefined ? [] : Array.isArray(v) ? v : [v];
      return [...new Set(arr.map((x) => Number.parseInt(x, 10)).filter((n) => Number.isInteger(n) && n > 0))];
    });

/** Valide `data` ; retourne { data } ou { errors: { champ: message } }. */
function validate(schema, data) {
  const result = schema.safeParse(data || {});
  if (result.success) return { data: result.data, errors: null };
  const errors = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || '_form';
    if (!errors[key]) errors[key] = issue.message;
  }
  return { data: null, errors };
}

module.exports = {
  z,
  required,
  optionalText,
  checkbox,
  optionalEmail,
  optionalPhone,
  normalizePhone,
  amount,
  optionalId,
  idList,
  validate,
};
