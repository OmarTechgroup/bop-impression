const MODES_TARIF = Object.freeze({ UNITE: 'UNITE', LOT: 'LOT', M2: 'M2' });

module.exports = (sequelize, DataTypes) => {
  const Produit = sequelize.define(
    'Produit',
    {
      categorieId: { type: DataTypes.INTEGER, allowNull: false },
      nom: { type: DataTypes.STRING(120), allowNull: false },
      description: { type: DataTypes.TEXT },
      modeTarif: { type: DataTypes.ENUM(...Object.values(MODES_TARIF)), allowNull: false, defaultValue: 'UNITE' },
      unite: {
        type: DataTypes.STRING(30),
        allowNull: false,
        defaultValue: 'pièce',
        comment: 'Libellé affiché : lot, pièce, m², feuille A3…',
      },
      quantiteLot: { type: DataTypes.INTEGER, comment: 'Nombre de pièces dans un lot (mode LOT)' },
      suiviStock: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment: 'Article stocké (support)',
      },
      actif: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { tableName: 'produits', indexes: [{ unique: true, fields: ['categorie_id', 'nom'] }] },
  );

  Produit.MODES_TARIF = MODES_TARIF;

  Produit.associate = (db) => {
    Produit.belongsTo(db.Categorie, { as: 'categorie', foreignKey: 'categorieId' });
    Produit.hasMany(db.Variante, { as: 'variantes', foreignKey: 'produitId' });
    Produit.hasMany(db.OptionProduit, { as: 'options', foreignKey: 'produitId' });
  };

  return Produit;
};
