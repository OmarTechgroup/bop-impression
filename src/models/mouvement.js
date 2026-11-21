const TYPES = Object.freeze({
  ENCAISSEMENT: 'ENCAISSEMENT',
  APPORT: 'APPORT',
  RETRAIT: 'RETRAIT',
  DEPENSE: 'DEPENSE',
  ANNULATION: 'ANNULATION',
  REMBOURSEMENT: 'REMBOURSEMENT',
});

module.exports = (sequelize, DataTypes) => {
  const Mouvement = sequelize.define(
    'Mouvement',
    {
      sessionId: { type: DataTypes.INTEGER, allowNull: false },
      type: { type: DataTypes.ENUM(...Object.values(TYPES)), allowNull: false },
      sens: { type: DataTypes.INTEGER, allowNull: false, comment: '+1 entrée, -1 sortie' },
      montant: { type: DataTypes.INTEGER, allowNull: false, comment: 'FCFA, toujours positif' },
      modePaiementId: { type: DataTypes.INTEGER, allowNull: false },
      estEspeces: { type: DataTypes.BOOLEAN, allowNull: false },
      motif: { type: DataTypes.STRING(255) },
      reference: { type: DataTypes.STRING(80) },
      mouvementAnnuleId: { type: DataTypes.INTEGER, unique: true, comment: 'Pour une ANNULATION : mouvement annulé' },
      annule: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      userId: { type: DataTypes.INTEGER, allowNull: false },
    },
    {
      tableName: 'mouvements',
      updatedAt: false,
      indexes: [{ fields: ['session_id'] }],
      hooks: {
        beforeUpdate(instance) {
          // Seul le drapeau « annule » peut évoluer : un mouvement est une écriture définitive.
          const changed = instance.changed() || [];
          if (changed.some((f) => f !== 'annule')) throw new Error('Un mouvement de caisse ne peut pas être modifié');
        },
        beforeDestroy() {
          throw new Error('Un mouvement de caisse ne peut pas être supprimé');
        },
      },
    },
  );

  Mouvement.TYPES = TYPES;

  Mouvement.associate = (db) => {
    Mouvement.belongsTo(db.SessionCaisse, { as: 'session', foreignKey: 'sessionId' });
    Mouvement.belongsTo(db.ModePaiement, { as: 'mode', foreignKey: 'modePaiementId' });
    Mouvement.belongsTo(db.User, { as: 'user', foreignKey: 'userId' });
    Mouvement.belongsTo(db.Mouvement, { as: 'origine', foreignKey: 'mouvementAnnuleId' });
  };

  return Mouvement;
};
