module.exports = (sequelize, DataTypes) => {
  const Transfert = sequelize.define(
    'Transfert',
    {
      depotSourceId: { type: DataTypes.INTEGER, allowNull: false },
      depotDestId: { type: DataTypes.INTEGER, allowNull: false },
      statut: { type: DataTypes.ENUM('EN_COURS', 'RECU', 'ANNULE'), allowNull: false, defaultValue: 'EN_COURS' },
      lignes: { type: DataTypes.JSON, allowNull: false, comment: '[{ varianteId, quantite }]' },
      motif: { type: DataTypes.STRING(255) },
      userId: { type: DataTypes.INTEGER, allowNull: false },
      clotureParId: { type: DataTypes.INTEGER },
      clotureLe: { type: DataTypes.DATE },
    },
    { tableName: 'transferts', indexes: [{ fields: ['statut'] }] },
  );
  Transfert.associate = (db) => {
    Transfert.belongsTo(db.Depot, { as: 'source', foreignKey: 'depotSourceId' });
    Transfert.belongsTo(db.Depot, { as: 'destination', foreignKey: 'depotDestId' });
    Transfert.belongsTo(db.User, { as: 'user', foreignKey: 'userId' });
    Transfert.belongsTo(db.User, { as: 'cloturePar', foreignKey: 'clotureParId' });
  };
  return Transfert;
};
