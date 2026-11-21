/** Paiement (sens +1) ou remboursement (sens -1) d'une commande, adossé à un mouvement de caisse. */
module.exports = (sequelize, DataTypes) => {
  const CommandePaiement = sequelize.define(
    'CommandePaiement',
    {
      commandeId: { type: DataTypes.INTEGER, allowNull: false },
      mouvementId: { type: DataTypes.INTEGER, allowNull: false, unique: true },
      sessionId: { type: DataTypes.INTEGER, allowNull: false },
      sens: { type: DataTypes.INTEGER, allowNull: false },
      montant: { type: DataTypes.INTEGER, allowNull: false },
      modePaiementId: { type: DataTypes.INTEGER, allowNull: false },
      nature: { type: DataTypes.STRING(20), allowNull: false, comment: 'ACOMPTE, PAIEMENT, SOLDE, REMBOURSEMENT' },
      annule: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      userId: { type: DataTypes.INTEGER, allowNull: false },
    },
    {
      tableName: 'commande_paiements',
      updatedAt: false,
      indexes: [{ fields: ['commande_id'] }],
      hooks: {
        beforeUpdate(instance) {
          if ((instance.changed() || []).some((f) => f !== 'annule'))
            throw new Error('Un paiement ne peut pas être modifié');
        },
        beforeDestroy() {
          throw new Error('Un paiement ne peut pas être supprimé');
        },
      },
    },
  );
  CommandePaiement.associate = (db) => {
    CommandePaiement.belongsTo(db.Commande, { as: 'commande', foreignKey: 'commandeId' });
    CommandePaiement.belongsTo(db.Mouvement, { as: 'mouvement', foreignKey: 'mouvementId' });
    CommandePaiement.belongsTo(db.SessionCaisse, { as: 'session', foreignKey: 'sessionId' });
    CommandePaiement.belongsTo(db.ModePaiement, { as: 'mode', foreignKey: 'modePaiementId' });
    CommandePaiement.belongsTo(db.User, { as: 'user', foreignKey: 'userId' });
  };
  return CommandePaiement;
};
