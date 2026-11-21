/** Nomenclature : une variante vendue consomme N unités d'une variante stockée. */
module.exports = (sequelize, DataTypes) => {
  const Composant = sequelize.define(
    'Composant',
    {
      varianteId: { type: DataTypes.INTEGER, allowNull: false, comment: 'Variante vendue' },
      composantId: { type: DataTypes.INTEGER, allowNull: false, comment: 'Variante stockée consommée' },
      quantite: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    },
    { tableName: 'composants', indexes: [{ unique: true, fields: ['variante_id', 'composant_id'] }] },
  );
  Composant.associate = (db) => {
    Composant.belongsTo(db.Variante, { as: 'variante', foreignKey: 'varianteId' });
    Composant.belongsTo(db.Variante, { as: 'composant', foreignKey: 'composantId' });
  };
  return Composant;
};
