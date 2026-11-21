module.exports = (sequelize, DataTypes) => {
  const Variante = sequelize.define(
    'Variante',
    {
      produitId: { type: DataTypes.INTEGER, allowNull: false },
      libelle: { type: DataTypes.STRING(80), allowNull: false, defaultValue: 'Standard' },
      reference: { type: DataTypes.STRING(40), allowNull: false, unique: true },
      prixClient: { type: DataTypes.INTEGER, allowNull: false, comment: 'FCFA, prix de base (modifiable à la vente)' },
      prixRevendeur: { type: DataTypes.INTEGER, comment: 'FCFA ; NULL = prix client' },
      coutRevient: { type: DataTypes.INTEGER, comment: 'FCFA ; NULL = inconnu (marge non calculée)' },
      ordre: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      actif: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { tableName: 'variantes', indexes: [{ fields: ['produit_id'] }] },
  );
  Variante.associate = (db) => {
    Variante.belongsTo(db.Produit, { as: 'produit', foreignKey: 'produitId' });
  };
  return Variante;
};
