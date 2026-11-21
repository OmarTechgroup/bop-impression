module.exports = (sequelize, DataTypes) => {
  const CommandeLigne = sequelize.define(
    'CommandeLigne',
    {
      commandeId: { type: DataTypes.INTEGER, allowNull: false },
      varianteId: { type: DataTypes.INTEGER, comment: 'NULL = ligne libre' },
      designation: { type: DataTypes.STRING(200), allowNull: false },
      modeTarif: { type: DataTypes.ENUM('UNITE', 'LOT', 'M2'), allowNull: false },
      unite: { type: DataTypes.STRING(30), allowNull: false },
      quantite: { type: DataTypes.INTEGER, allowNull: false },
      largeur: { type: DataTypes.DOUBLE },
      hauteur: { type: DataTypes.DOUBLE },
      uniteMesure: { type: DataTypes.ENUM('m', 'cm') },
      surface: { type: DataTypes.DOUBLE, comment: 'm² par exemplaire' },
      prixBase: { type: DataTypes.INTEGER, comment: 'Prix catalogue pour ce type de client' },
      prixUnitaire: { type: DataTypes.INTEGER, allowNull: false, comment: 'Prix pratiqué (unité, lot ou m²)' },
      options: { type: DataTypes.JSON, comment: '[{ id, libelle, supplement }]' },
      montantOptions: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      total: { type: DataTypes.INTEGER, allowNull: false },
      ordre: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    },
    {
      tableName: 'commande_lignes',
      updatedAt: false,
      indexes: [{ fields: ['commande_id'] }, { fields: ['variante_id'] }],
    },
  );
  CommandeLigne.associate = (db) => {
    CommandeLigne.belongsTo(db.Commande, { as: 'commande', foreignKey: 'commandeId' });
    CommandeLigne.belongsTo(db.Variante, { as: 'variante', foreignKey: 'varianteId' });
  };
  return CommandeLigne;
};
