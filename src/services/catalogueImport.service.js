const { slugReference } = require('./catalogue.service');

/** Importe la grille de prix (idempotent : ne modifie pas les prix déjà saisis). */
async function importerCatalogue(data = require('../database/data/catalogue-bop')) {
  const { sequelize, Categorie, Produit, Variante, OptionProduit } = require('../models');
  const stats = { categories: 0, produits: 0, variantes: 0, options: 0 };

  await sequelize.transaction(async (transaction) => {
    for (const [ordreCat, groupe] of data.entries()) {
      const [categorie, catCreated] = await Categorie.findOrCreate({
        where: { nom: groupe.categorie },
        defaults: { ordre: ordreCat },
        transaction,
      });
      if (catCreated) stats.categories++;

      for (const p of groupe.produits) {
        const [produit, created] = await Produit.findOrCreate({
          where: { categorieId: categorie.id, nom: p.nom },
          defaults: {
            modeTarif: p.modeTarif,
            unite: p.unite,
            suiviStock: Boolean(p.suiviStock),
            actif: p.actif !== false,
          },
          transaction,
        });
        if (created) stats.produits++;

        for (const [ordre, [libelle, prixClient, prixRevendeur]] of p.variantes.entries()) {
          const reference = slugReference(p.nom, libelle === 'Standard' ? '' : libelle);
          const [, vCreated] = await Variante.findOrCreate({
            where: { reference },
            defaults: { produitId: produit.id, libelle, prixClient, prixRevendeur, ordre },
            transaction,
          });
          if (vCreated) stats.variantes++;
        }
        for (const o of p.options || []) {
          const [, oCreated] = await OptionProduit.findOrCreate({
            where: { produitId: produit.id, libelle: o.libelle },
            defaults: o,
            transaction,
          });
          if (oCreated) stats.options++;
        }
      }
    }
  });
  return stats;
}

module.exports = { importerCatalogue };
