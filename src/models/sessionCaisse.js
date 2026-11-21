const STATUTS = Object.freeze({ OUVERTE: 'OUVERTE', CLOTUREE: 'CLOTUREE', VALIDEE: 'VALIDEE' });

module.exports = (sequelize, DataTypes) => {
  const SessionCaisse = sequelize.define(
    'SessionCaisse',
    {
      caisseId: { type: DataTypes.INTEGER, allowNull: false },
      siteId: { type: DataTypes.INTEGER, allowNull: false },
      userId: { type: DataTypes.INTEGER, allowNull: false, comment: 'Personne qui a ouvert la session' },
      statut: { type: DataTypes.ENUM(...Object.values(STATUTS)), allowNull: false, defaultValue: STATUTS.OUVERTE },
      fondInitial: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      comptageOuverture: { type: DataTypes.JSON },
      ouvertLe: { type: DataTypes.DATE, allowNull: false },
      clotureLe: { type: DataTypes.DATE },
      clotureParId: { type: DataTypes.INTEGER },
      theoriqueEspeces: { type: DataTypes.INTEGER },
      reelEspeces: { type: DataTypes.INTEGER },
      ecart: { type: DataTypes.INTEGER },
      justification: { type: DataTypes.TEXT },
      comptageCloture: { type: DataTypes.JSON },
      recapModes: { type: DataTypes.JSON, comment: 'Encaissé par mode figé à la clôture' },
      fondLaisse: { type: DataTypes.INTEGER },
      valideParId: { type: DataTypes.INTEGER },
      valideLe: { type: DataTypes.DATE },
      // Renseignées uniquement quand statut = OUVERTE : index uniques = une session ouverte par caisse et par personne.
      caisseOuverteId: { type: DataTypes.INTEGER, unique: true },
      userOuvertId: { type: DataTypes.INTEGER, unique: true },
    },
    { tableName: 'sessions_caisse', indexes: [{ fields: ['caisse_id', 'ouvert_le'] }, { fields: ['statut'] }] },
  );

  SessionCaisse.STATUTS = STATUTS;

  SessionCaisse.associate = (db) => {
    SessionCaisse.belongsTo(db.Caisse, { as: 'caisse', foreignKey: 'caisseId' });
    SessionCaisse.belongsTo(db.Site, { as: 'site', foreignKey: 'siteId' });
    SessionCaisse.belongsTo(db.User, { as: 'caissier', foreignKey: 'userId' });
    SessionCaisse.belongsTo(db.User, { as: 'cloturePar', foreignKey: 'clotureParId' });
    SessionCaisse.belongsTo(db.User, { as: 'validePar', foreignKey: 'valideParId' });
    SessionCaisse.hasMany(db.Mouvement, { as: 'mouvements', foreignKey: 'sessionId' });
  };

  return SessionCaisse;
};
