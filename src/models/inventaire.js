module.exports = (sequelize, DataTypes) => {
  const Inventaire = sequelize.define(
    'Inventaire',
    {
      depotId: { type: DataTypes.INTEGER, allowNull: false },
      lignes: { type: DataTypes.JSON, allowNull: false, comment: '[{ varianteId, theorique, compte, ecart }]' },
      nbEcarts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      commentaire: { type: DataTypes.STRING(255) },
      userId: { type: DataTypes.INTEGER, allowNull: false },
    },
    { tableName: 'inventaires', updatedAt: false },
  );
  Inventaire.associate = (db) => {
    Inventaire.belongsTo(db.Depot, { as: 'depot', foreignKey: 'depotId' });
    Inventaire.belongsTo(db.User, { as: 'user', foreignKey: 'userId' });
  };
  return Inventaire;
};
