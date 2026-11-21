module.exports = (sequelize, DataTypes) => {
  const Caisse = sequelize.define(
    'Caisse',
    {
      siteId: { type: DataTypes.INTEGER, allowNull: false },
      code: { type: DataTypes.STRING(20), allowNull: false },
      libelle: { type: DataTypes.STRING(120), allowNull: false },
      plafondEspeces: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        comment: 'FCFA ; 0 = pas de plafond. Alerte « remise au coffre » au-delà.',
      },
      seuilEcart: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1000,
        comment: 'FCFA ; au-delà, justification et validation obligatoires à la clôture',
      },
      actif: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    {
      tableName: 'caisses',
      indexes: [{ unique: true, fields: ['site_id', 'code'] }],
    },
  );

  Caisse.associate = (db) => {
    Caisse.belongsTo(db.Site, { as: 'site', foreignKey: 'siteId' });
    Caisse.belongsToMany(db.User, {
      through: db.CaisseUser,
      as: 'caissiers',
      foreignKey: 'caisseId',
      otherKey: 'userId',
    });
  };

  return Caisse;
};
