module.exports = (sequelize, DataTypes) => {
  const Client = sequelize.define(
    'Client',
    {
      nom: { type: DataTypes.STRING(160), allowNull: false },
      telephone: { type: DataTypes.STRING(30) },
      email: { type: DataTypes.STRING(160) },
      adresse: { type: DataTypes.STRING(255) },
      type: { type: DataTypes.ENUM('PARTICULIER', 'REVENDEUR'), allowNull: false, defaultValue: 'PARTICULIER' },
      notes: { type: DataTypes.TEXT },
      ownerId: { type: DataTypes.INTEGER, allowNull: false, comment: 'Utilisateur qui gère ce client' },
      siteId: { type: DataTypes.INTEGER, allowNull: false },
      actif: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { tableName: 'clients', indexes: [{ fields: ['owner_id'] }, { fields: ['site_id'] }, { fields: ['telephone'] }] },
  );
  Client.associate = (db) => {
    Client.belongsTo(db.User, { as: 'owner', foreignKey: 'ownerId' });
    Client.belongsTo(db.Site, { as: 'site', foreignKey: 'siteId' });
    Client.hasMany(db.Commande, { as: 'commandes', foreignKey: 'clientId' });
  };
  return Client;
};
