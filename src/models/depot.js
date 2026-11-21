module.exports = (sequelize, DataTypes) => {
  const Depot = sequelize.define(
    'Depot',
    {
      siteId: { type: DataTypes.INTEGER, allowNull: false },
      code: { type: DataTypes.STRING(20), allowNull: false },
      nom: { type: DataTypes.STRING(120), allowNull: false },
      estPrincipal: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      actif: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    {
      tableName: 'depots',
      indexes: [{ unique: true, fields: ['site_id', 'code'] }],
    },
  );

  Depot.associate = (db) => {
    Depot.belongsTo(db.Site, { as: 'site', foreignKey: 'siteId' });
  };

  return Depot;
};
