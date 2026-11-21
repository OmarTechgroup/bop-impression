module.exports = (sequelize, DataTypes) => {
  const Site = sequelize.define(
    'Site',
    {
      code: {
        type: DataTypes.STRING(10),
        allowNull: false,
        unique: true,
        comment: 'Utilisé dans la numérotation des documents (FAC-<code>-2026-00001)',
      },
      nom: { type: DataTypes.STRING(120), allowNull: false },
      adresse: { type: DataTypes.STRING(255) },
      telephone: { type: DataTypes.STRING(40) },
      email: { type: DataTypes.STRING(160) },
      ninea: { type: DataTypes.STRING(40) },
      rccm: { type: DataTypes.STRING(60) },
      piedFacture: { type: DataTypes.TEXT },
      tvaActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      tvaTaux: { type: DataTypes.DECIMAL(5, 2), allowNull: false, defaultValue: 18 },
      actif: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { tableName: 'sites' },
  );

  Site.associate = (db) => {
    Site.hasMany(db.Depot, { as: 'depots', foreignKey: 'siteId' });
    Site.hasMany(db.Caisse, { as: 'caisses', foreignKey: 'siteId' });
    Site.hasMany(db.User, { as: 'users', foreignKey: 'siteId' });
  };

  return Site;
};
