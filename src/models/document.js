const TYPES = Object.freeze({ DEVIS: 'DEVIS', FACTURE: 'FACTURE', RECU: 'RECU' });
const PREFIXES = Object.freeze({ DEVIS: 'DEV', FACTURE: 'FAC', RECU: 'REC' });

/**
 * Devis, facture ou reçu émis pour une commande. Le contenu est figé à l'émission (`contenu`)
 * et le PDF est régénéré à l'identique à partir de cet instantané.
 */
module.exports = (sequelize, DataTypes) => {
  const Document = sequelize.define(
    'Document',
    {
      type: { type: DataTypes.ENUM(...Object.values(TYPES)), allowNull: false },
      numero: { type: DataTypes.STRING(30), allowNull: false, unique: true },
      siteId: { type: DataTypes.INTEGER, allowNull: false },
      commandeId: { type: DataTypes.INTEGER, allowNull: false },
      paiementId: { type: DataTypes.INTEGER, unique: true, comment: 'Reçu : paiement concerné' },
      userId: { type: DataTypes.INTEGER, allowNull: false },
      montant: { type: DataTypes.INTEGER, allowNull: false, comment: 'Total (devis, facture) ou montant reçu' },
      contenu: { type: DataTypes.JSON, allowNull: false },
      statut: { type: DataTypes.ENUM('EMIS', 'ANNULE'), allowNull: false, defaultValue: 'EMIS' },
      remplaceParId: { type: DataTypes.INTEGER },
      motifAnnulation: { type: DataTypes.STRING(255) },
      jeton: { type: DataTypes.STRING(64), allowNull: false, unique: true, comment: 'Lien de partage public' },
      jetonExpireLe: { type: DataTypes.DATE, allowNull: false },
    },
    {
      tableName: 'documents',
      updatedAt: false,
      indexes: [{ fields: ['commande_id'] }, { fields: ['site_id', 'type', 'created_at'] }],
      hooks: {
        beforeUpdate(instance) {
          const permis = ['statut', 'remplaceParId', 'motifAnnulation', 'jeton', 'jetonExpireLe'];
          if ((instance.changed() || []).some((f) => !permis.includes(f)))
            throw new Error('Un document émis ne peut pas être modifié');
        },
        beforeDestroy() {
          throw new Error('Un document émis ne peut pas être supprimé');
        },
      },
    },
  );
  Document.TYPES = TYPES;
  Document.PREFIXES = PREFIXES;
  Document.associate = (db) => {
    Document.belongsTo(db.Commande, { as: 'commande', foreignKey: 'commandeId' });
    Document.belongsTo(db.Site, { as: 'site', foreignKey: 'siteId' });
    Document.belongsTo(db.User, { as: 'user', foreignKey: 'userId' });
    Document.belongsTo(db.Document, { as: 'remplacant', foreignKey: 'remplaceParId' });
  };
  return Document;
};
