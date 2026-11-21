/** Notification dans l'application (doublée d'un push FCM si configuré). */
module.exports = (sequelize, DataTypes) => {
  const Notification = sequelize.define(
    'Notification',
    {
      userId: { type: DataTypes.INTEGER, allowNull: false },
      type: { type: DataTypes.STRING(40), allowNull: false },
      titre: { type: DataTypes.STRING(120), allowNull: false },
      corps: { type: DataTypes.STRING(255) },
      url: { type: DataTypes.STRING(255) },
      luLe: { type: DataTypes.DATE },
    },
    { tableName: 'notifications', updatedAt: false, indexes: [{ fields: ['user_id', 'lu_le'] }] },
  );
  Notification.associate = (db) => {
    Notification.belongsTo(db.User, { as: 'user', foreignKey: 'userId' });
  };
  return Notification;
};
