module.exports = (sequelize, DataTypes) => {
  const StockNiveau = sequelize.define(
    'StockNiveau',
    {
      varianteId: { type: DataTypes.INTEGER, allowNull: false },
      depotId: { type: DataTypes.INTEGER, allowNull: false },
      quantite: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      seuilAlerte: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    },
    { tableName: 'stock_niveaux', indexes: [{ unique: true, fields: ['variante_id', 'depot_id'] }] },
  );
  StockNiveau.associate = (db) => {
    StockNiveau.belongsTo(db.Variante, { as: 'variante', foreignKey: 'varianteId' });
    StockNiveau.belongsTo(db.Depot, { as: 'depot', foreignKey: 'depotId' });
  };
  return StockNiveau;
};
