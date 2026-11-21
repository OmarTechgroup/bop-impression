module.exports = (sequelize, DataTypes) => {
  const AuditLog = sequelize.define(
    'AuditLog',
    {
      userId: { type: DataTypes.INTEGER },
      siteId: { type: DataTypes.INTEGER, comment: 'Site concerné, pour filtrer le journal des gérants' },
      action: { type: DataTypes.STRING(60), allowNull: false },
      entite: { type: DataTypes.STRING(60) },
      entiteId: { type: DataTypes.INTEGER },
      avant: { type: DataTypes.JSON },
      apres: { type: DataTypes.JSON },
      ip: { type: DataTypes.STRING(64) },
      userAgent: { type: DataTypes.STRING(255) },
    },
    {
      tableName: 'audit_logs',
      updatedAt: false,
      indexes: [{ fields: ['created_at'] }, { fields: ['action'] }, { fields: ['site_id'] }, { fields: ['user_id'] }],
    },
  );

  AuditLog.associate = (db) => {
    AuditLog.belongsTo(db.User, { as: 'user', foreignKey: 'userId' });
    AuditLog.belongsTo(db.Site, { as: 'site', foreignKey: 'siteId' });
  };

  return AuditLog;
};
