module.exports = (sequelize, DataTypes) => {
  const OptionProduit = sequelize.define(
    'OptionProduit',
    {
      produitId: { type: DataTypes.INTEGER, allowNull: false },
      libelle: { type: DataTypes.STRING(80), allowNull: false },
      supplementClient: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        comment: 'FCFA par unité vendue',
      },
      supplementRevendeur: { type: DataTypes.INTEGER, comment: 'FCFA ; NULL = supplément client' },
      actif: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { tableName: 'options_produit', indexes: [{ fields: ['produit_id'] }] },
  );
  OptionProduit.associate = (db) => {
    OptionProduit.belongsTo(db.Produit, { as: 'produit', foreignKey: 'produitId' });
  };
  return OptionProduit;
};
