const STATUTS = Object.freeze({ EN_COURS: 'EN_COURS', PRETE: 'PRETE', LIVREE: 'LIVREE', ANNULEE: 'ANNULEE' });

module.exports = (sequelize, DataTypes) => {
  const Commande = sequelize.define(
    'Commande',
    {
      numero: { type: DataTypes.STRING(30), allowNull: false, unique: true },
      siteId: { type: DataTypes.INTEGER, allowNull: false },
      userId: { type: DataTypes.INTEGER, allowNull: false, comment: 'Auteur de la commande' },
      caisseId: { type: DataTypes.INTEGER, comment: 'Caisse ouverte par l’auteur à la création' },
      clientId: { type: DataTypes.INTEGER, comment: 'NULL = client de passage' },
      clientNom: { type: DataTypes.STRING(160), allowNull: false },
      clientTelephone: { type: DataTypes.STRING(30) },
      typeClient: { type: DataTypes.ENUM('PARTICULIER', 'REVENDEUR'), allowNull: false, defaultValue: 'PARTICULIER' },
      statut: { type: DataTypes.ENUM(...Object.values(STATUTS)), allowNull: false, defaultValue: STATUTS.EN_COURS },
      dateLivraison: { type: DataTypes.DATEONLY },
      notes: { type: DataTypes.TEXT },
      total: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, comment: 'FCFA TTC' },
      totalBase: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        comment: 'Total aux prix catalogue (remises)',
      },
      montantPaye: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        comment: 'Encaissé net (paiements - remboursements)',
      },
      stockConsomme: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    },
    {
      tableName: 'commandes',
      indexes: [
        { fields: ['site_id', 'created_at'] },
        { fields: ['user_id'] },
        { fields: ['caisse_id'] },
        { fields: ['client_id'] },
        { fields: ['statut'] },
      ],
    },
  );

  Commande.STATUTS = STATUTS;

  /** NON_PAYEE, ACOMPTE, PAYEE ou A_REMBOURSER (commande annulée avec un encaissement restant). */
  Commande.prototype.statutPaiement = function statutPaiement() {
    if (this.statut === 'ANNULEE') return this.montantPaye > 0 ? 'A_REMBOURSER' : 'NON_PAYEE';
    if (this.montantPaye <= 0) return this.total === 0 ? 'PAYEE' : 'NON_PAYEE';
    return this.montantPaye >= this.total ? 'PAYEE' : 'ACOMPTE';
  };
  Commande.prototype.resteAPayer = function resteAPayer() {
    return this.statut === 'ANNULEE' ? 0 : Math.max(0, this.total - this.montantPaye);
  };

  Commande.associate = (db) => {
    Commande.belongsTo(db.Site, { as: 'site', foreignKey: 'siteId' });
    Commande.belongsTo(db.User, { as: 'user', foreignKey: 'userId' });
    Commande.belongsTo(db.Caisse, { as: 'caisse', foreignKey: 'caisseId' });
    Commande.belongsTo(db.Client, { as: 'client', foreignKey: 'clientId' });
    Commande.hasMany(db.CommandeLigne, { as: 'lignes', foreignKey: 'commandeId' });
    Commande.hasMany(db.CommandeEvenement, { as: 'evenements', foreignKey: 'commandeId' });
    Commande.hasMany(db.CommandePaiement, { as: 'paiements', foreignKey: 'commandeId' });
  };

  return Commande;
};
