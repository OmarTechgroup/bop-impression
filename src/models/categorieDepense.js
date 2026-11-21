module.exports = (sequelize, DataTypes) => {
  const CategorieDepense = sequelize.define(
    'CategorieDepense',
    {
      code: { type: DataTypes.STRING(20), allowNull: false, unique: true },
      nom: { type: DataTypes.STRING(80), allowNull: false },
      compte: { type: DataTypes.STRING(10), comment: 'Compte de charge (SYSCOHADA) pour la comptabilité' },
      ordre: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      actif: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { tableName: 'categories_depense' },
  );
  return CategorieDepense;
};
