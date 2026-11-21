module.exports = (sequelize, DataTypes) => {
  const CaisseUser = sequelize.define(
    'CaisseUser',
    {
      caisseId: { type: DataTypes.INTEGER, allowNull: false, primaryKey: true },
      userId: { type: DataTypes.INTEGER, allowNull: false, primaryKey: true },
    },
    { tableName: 'caisse_users', updatedAt: false },
  );
  return CaisseUser;
};
