'use strict';

const { bootstrap } = require('../../services/bootstrap.service');

/** Site principal, dépôt principal, caisse 1 et compte administrateur (idempotent). */
module.exports = {
  async up() {
    const result = await bootstrap({
      adminEmail: process.env.ADMIN_EMAIL || 'admin@bop-impression.sn',
      adminName: process.env.ADMIN_NAME || 'Administrateur',
      adminPassword: process.env.ADMIN_PASSWORD || undefined,
    });
    if (result.adminPassword && !process.env.ADMIN_PASSWORD) {
      console.log('\n================ COMPTE ADMINISTRATEUR ================');
      console.log(`  Identifiant : ${process.env.ADMIN_EMAIL || 'admin@bop-impression.sn'}`);
      console.log(`  Mot de passe provisoire : ${result.adminPassword}`);
      console.log('  (à changer à la première connexion — affiché une seule fois)');
      console.log('=======================================================\n');
    }
  },

  async down() {
    // Données de référence : pas de suppression automatique.
  },
};
