/** Historique d'une commande : création, modification, changements de statut (et paiements au sprint 6). */
module.exports = (sequelize, DataTypes) => {
  const CommandeEvenement = sequelize.define(
    'CommandeEvenement',
    {
      commandeId: { type: DataTypes.INTEGER, allowNull: false },
      type: { type: DataTypes.STRING(30), allowNull: false },
      de: { type: DataTypes.STRING(20) },
      vers: { type: DataTypes.STRING(20) },
      detail: { type: DataTypes.STRING(255) },
      userId: { type: DataTypes.INTEGER, allowNull: false },
    },
    { tableName: 'commande_evenements', updatedAt: false, indexes: [{ fields: ['commande_id'] }] },
  );
  CommandeEvenement.associate = (db) => {
    CommandeEvenement.belongsTo(db.User, { as: 'user', foreignKey: 'userId' });
  };
  return CommandeEvenement;
};
