const TYPES = Object.freeze({
  ENTREE: 'ENTREE',
  SORTIE: 'SORTIE',
  TRANSFERT_SORTIE: 'TRANSFERT_SORTIE',
  TRANSFERT_ENTREE: 'TRANSFERT_ENTREE',
  INVENTAIRE: 'INVENTAIRE',
  VENTE: 'VENTE',
  RETOUR_VENTE: 'RETOUR_VENTE',
});

module.exports = (sequelize, DataTypes) => {
  const MouvementStock = sequelize.define(
    'MouvementStock',
    {
      varianteId: { type: DataTypes.INTEGER, allowNull: false },
      depotId: { type: DataTypes.INTEGER, allowNull: false },
      type: { type: DataTypes.ENUM(...Object.values(TYPES)), allowNull: false },
      quantite: { type: DataTypes.INTEGER, allowNull: false, comment: 'Variation signée (+ entrée, − sortie)' },
      stockApres: { type: DataTypes.INTEGER, allowNull: false },
      coutUnitaire: { type: DataTypes.INTEGER, comment: 'FCFA, à la réception' },
      motif: { type: DataTypes.STRING(255) },
      reference: { type: DataTypes.STRING(80), comment: 'BL fournisseur, n° de commande…' },
      transfertId: { type: DataTypes.INTEGER },
      inventaireId: { type: DataTypes.INTEGER },
      userId: { type: DataTypes.INTEGER, allowNull: false },
    },
    {
      tableName: 'mouvements_stock',
      updatedAt: false,
      indexes: [{ fields: ['depot_id', 'created_at'] }, { fields: ['variante_id'] }],
      hooks: {
        beforeUpdate() {
          throw new Error('Un mouvement de stock ne peut pas être modifié');
        },
        beforeDestroy() {
          throw new Error('Un mouvement de stock ne peut pas être supprimé');
        },
      },
    },
  );
  MouvementStock.TYPES = TYPES;
  MouvementStock.associate = (db) => {
    MouvementStock.belongsTo(db.Variante, { as: 'variante', foreignKey: 'varianteId' });
    MouvementStock.belongsTo(db.Depot, { as: 'depot', foreignKey: 'depotId' });
    MouvementStock.belongsTo(db.User, { as: 'user', foreignKey: 'userId' });
  };
  return MouvementStock;
};
