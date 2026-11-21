/** Appareil inscrit aux notifications push (jeton FCM). */
module.exports = (sequelize, DataTypes) => {
  const Appareil = sequelize.define(
    'Appareil',
    {
      userId: { type: DataTypes.INTEGER, allowNull: false },
      jeton: { type: DataTypes.STRING(512), allowNull: false },
      empreinte: { type: DataTypes.STRING(64), allowNull: false, unique: true, comment: 'SHA-256 du jeton' },
      userAgent: { type: DataTypes.STRING(255) },
      vuLe: { type: DataTypes.DATE, allowNull: false },
    },
    { tableName: 'appareils', indexes: [{ fields: ['user_id'] }] },
  );
  return Appareil;
};
