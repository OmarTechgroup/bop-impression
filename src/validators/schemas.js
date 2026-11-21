const {
  z,
  required,
  optionalText,
  checkbox,
  optionalEmail,
  optionalPhone,
  amount,
  optionalId,
  idList,
} = require('./common');
const { ROLES } = require('../config/permissions');

const login = z.object({
  identifiant: required('Identifiant', 160),
  password: z.string({ error: 'Mot de passe obligatoire' }).min(1, 'Mot de passe obligatoire'),
});

const passwordChange = z
  .object({
    current: z.string({ error: 'Mot de passe actuel obligatoire' }).min(1, 'Mot de passe actuel obligatoire'),
    nouveau: z
      .string({ error: 'Nouveau mot de passe obligatoire' })
      .min(8, '8 caractères minimum')
      .max(128, '128 caractères maximum'),
    confirmation: z.string().optional(),
  })
  .refine((d) => d.nouveau === d.confirmation, { path: ['confirmation'], message: 'Les deux mots de passe diffèrent' })
  .refine((d) => d.nouveau !== d.current, {
    path: ['nouveau'],
    message: "Choisissez un mot de passe différent de l'actuel",
  });

const user = z
  .object({
    prenom: required('Prénom', 80),
    nom: required('Nom', 80),
    email: optionalEmail(),
    telephone: optionalPhone(),
    role: z.enum(Object.values(ROLES), { error: 'Rôle invalide' }),
    siteId: optionalId(),
  })
  .refine((d) => d.email || d.telephone, {
    path: ['email'],
    message: 'Renseignez un e-mail ou un téléphone (identifiant de connexion)',
  })
  .refine((d) => d.role === ROLES.ADMIN || d.siteId, {
    path: ['siteId'],
    message: 'Un gérant ou un caissier doit être rattaché à un site',
  })
  .transform((d) => (d.role === ROLES.ADMIN ? { ...d, siteId: null } : d));

const site = z.object({
  code: z
    .string({ error: 'Code obligatoire' })
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{1,10}$/, '1 à 10 lettres ou chiffres, sans espace (ex. SP, DKR)'),
  nom: required('Nom', 120),
  adresse: optionalText(255),
  telephone: optionalText(40),
  email: optionalEmail(),
  ninea: optionalText(40),
  rccm: optionalText(60),
  piedFacture: optionalText(2000),
  tvaActive: checkbox(),
  tvaTaux: z
    .any()
    .optional()
    .transform((v) => (v === undefined || String(v).trim() === '' ? 18 : Number(String(v).replace(',', '.'))))
    .refine((n) => Number.isFinite(n) && n >= 0 && n <= 100, 'Taux entre 0 et 100'),
});

const depot = z.object({
  code: z
    .string({ error: 'Code obligatoire' })
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{1,20}$/, '1 à 20 lettres, chiffres ou tirets'),
  nom: required('Nom', 120),
  estPrincipal: checkbox(),
});

const caisse = z.object({
  siteId: optionalId(),
  code: z
    .string({ error: 'Code obligatoire' })
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{1,20}$/, '1 à 20 lettres, chiffres ou tirets (ex. C1)'),
  libelle: required('Libellé', 120),
  plafondEspeces: amount("Plafond d'espèces"),
  seuilEcart: amount("Seuil d'écart"),
  caissierIds: idList(),
});

module.exports = { login, passwordChange, user, site, depot, caisse };
