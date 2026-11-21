module.exports = (sequelize, DataTypes) => {
  const ModePaiement = sequelize.define(
    'ModePaiement',
    {
      code: { type: DataTypes.STRING(20), allowNull: false, unique: true },
      libelle: { type: DataTypes.STRING(60), allowNull: false },
      estEspeces: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      ordre: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      actif: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { tableName: 'modes_paiement' },
  );
  return ModePaiement;
};
