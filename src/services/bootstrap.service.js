const { ROLES } = require('../config/permissions');
const { generateTemporaryPassword } = require('./password.service');

const MODES_PAIEMENT = [
  ['ESPECES', 'Espèces', true],
  ['WAVE', 'Wave', false],
  ['OM', 'Orange Money', false],
  ['FREE', 'Free Money', false],
  ['CARTE', 'Carte bancaire', false],
  ['CHEQUE', 'Chèque', false],
  ['VIREMENT', 'Virement', false],
];

/** Catégories de dépense initiales, avec le compte de charge SYSCOHADA utilisé par la comptabilité. */
const CATEGORIES_DEPENSE = [
  ['CONSO', "Consommables d'impression (encre, papier, film)", '6041'],
  ['SUPPORTS', 'Achats de supports (t-shirts, mugs…)', '601'],
  ['TRANSPORT', 'Transport et livraisons', '618'],
  ['LOYER', 'Loyer', '622'],
  ['ENERGIE', 'Électricité et eau', '605'],
  ['SALAIRES', 'Salaires et primes', '661'],
  ['TELECOM', 'Internet et téléphone', '628'],
  ['ENTRETIEN', 'Entretien et réparations', '624'],
  ['DIVERS', 'Divers', '658'],
];

/**
 * Données initiales idempotentes : site principal, dépôt principal, caisse 1, administrateur.
 * Retourne le mot de passe provisoire de l'admin s'il vient d'être créé.
 */
async function bootstrap({ adminEmail, adminName = 'Administrateur', adminPassword } = {}) {
  const { sequelize, Site, Depot, Caisse, User, ModePaiement, CategorieDepense } = require('../models');

  return sequelize.transaction(async (transaction) => {
    for (const [ordre, [code, libelle, estEspeces]] of MODES_PAIEMENT.entries()) {
      await ModePaiement.findOrCreate({ where: { code }, defaults: { libelle, estEspeces, ordre }, transaction });
    }
    for (const [ordre, [code, nom, compte]] of CATEGORIES_DEPENSE.entries()) {
      await CategorieDepense.findOrCreate({ where: { code }, defaults: { nom, compte, ordre }, transaction });
    }
    const [site] = await Site.findOrCreate({
      where: { code: 'SP' },
      defaults: { nom: 'Site principal' },
      transaction,
    });
    await Depot.findOrCreate({
      where: { siteId: site.id, code: 'DP' },
      defaults: { nom: 'Dépôt principal', estPrincipal: true },
      transaction,
    });
    await Caisse.findOrCreate({
      where: { siteId: site.id, code: 'C1' },
      defaults: { libelle: 'Caisse 1 · Comptoir', plafondEspeces: 150000, seuilEcart: 1000 },
      transaction,
    });

    let createdPassword = null;
    if (adminEmail) {
      const existing = await User.findOne({ where: { email: adminEmail }, transaction });
      if (!existing) {
        createdPassword = adminPassword || generateTemporaryPassword();
        const [prenom, ...rest] = adminName.split(' ');
        await User.create(
          {
            prenom,
            nom: rest.join(' ') || '',
            email: adminEmail,
            role: ROLES.ADMIN,
            siteId: null,
            passwordHash: await User.hashPassword(createdPassword),
            mustChangePassword: !adminPassword,
          },
          { transaction },
        );
      }
    }
    return { siteId: site.id, adminPassword: createdPassword };
  });
}

module.exports = { bootstrap };
