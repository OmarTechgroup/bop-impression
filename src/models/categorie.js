module.exports = (sequelize, DataTypes) => {
  const Categorie = sequelize.define(
    'Categorie',
    {
      nom: { type: DataTypes.STRING(80), allowNull: false, unique: true },
      ordre: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      actif: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { tableName: 'categories' },
  );
  Categorie.associate = (db) => {
    Categorie.hasMany(db.Produit, { as: 'produits', foreignKey: 'categorieId' });
  };
  return Categorie;
};
