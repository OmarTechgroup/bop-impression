/** Dépense : payée depuis une session de caisse (mouvement DEPENSE) ou hors caisse. */
module.exports = (sequelize, DataTypes) => {
  const Depense = sequelize.define(
    'Depense',
    {
      numero: { type: DataTypes.STRING(30), allowNull: false, unique: true },
      siteId: { type: DataTypes.INTEGER, allowNull: false },
      userId: { type: DataTypes.INTEGER, allowNull: false },
      categorieId: { type: DataTypes.INTEGER, allowNull: false },
      libelle: { type: DataTypes.STRING(200), allowNull: false },
      fournisseur: { type: DataTypes.STRING(160) },
      montant: { type: DataTypes.INTEGER, allowNull: false },
      dateDepense: { type: DataTypes.DATEONLY, allowNull: false },
      source: { type: DataTypes.ENUM('CAISSE', 'HORS_CAISSE'), allowNull: false },
      caisseId: { type: DataTypes.INTEGER },
      sessionId: { type: DataTypes.INTEGER },
      mouvementId: { type: DataTypes.INTEGER, unique: true },
      modePaiementId: { type: DataTypes.INTEGER, allowNull: false },
      justificatif: { type: DataTypes.STRING(120), comment: 'Nom du fichier dans storage/justificatifs' },
      justificatifType: { type: DataTypes.STRING(40) },
      statut: { type: DataTypes.ENUM('ACTIVE', 'ANNULEE'), allowNull: false, defaultValue: 'ACTIVE' },
      motifAnnulation: { type: DataTypes.STRING(255) },
    },
    {
      tableName: 'depenses',
      indexes: [
        { fields: ['site_id', 'date_depense'] },
        { fields: ['categorie_id'] },
        { fields: ['user_id'] },
        { fields: ['caisse_id'] },
      ],
    },
  );
  Depense.associate = (db) => {
    Depense.belongsTo(db.Site, { as: 'site', foreignKey: 'siteId' });
    Depense.belongsTo(db.User, { as: 'user', foreignKey: 'userId' });
    Depense.belongsTo(db.CategorieDepense, { as: 'categorie', foreignKey: 'categorieId' });
    Depense.belongsTo(db.Caisse, { as: 'caisse', foreignKey: 'caisseId' });
    Depense.belongsTo(db.SessionCaisse, { as: 'session', foreignKey: 'sessionId' });
    Depense.belongsTo(db.ModePaiement, { as: 'mode', foreignKey: 'modePaiementId' });
  };
  return Depense;
};
