/** Compteurs de numérotation par site, type de document et année (sans trou ni doublon). */
module.exports = (sequelize, DataTypes) => {
  const Sequence = sequelize.define(
    'Sequence',
    {
      siteId: { type: DataTypes.INTEGER, allowNull: false },
      type: { type: DataTypes.STRING(10), allowNull: false, comment: 'CMD, DEV, FAC, REC…' },
      annee: { type: DataTypes.INTEGER, allowNull: false },
      valeur: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    },
    { tableName: 'sequences', indexes: [{ unique: true, fields: ['site_id', 'type', 'annee'] }] },
  );

  /** Prochain numéro, à appeler dans la transaction qui crée le document. */
  Sequence.prochain = async function prochain({ siteId, type, annee, transaction }) {
    await Sequence.findOrCreate({ where: { siteId, type, annee }, defaults: { valeur: 0 }, transaction });
    const seq = await Sequence.findOne({ where: { siteId, type, annee }, transaction, lock: transaction.LOCK.UPDATE });
    await seq.update({ valeur: seq.valeur + 1 }, { transaction });
    return seq.valeur;
  };

  return Sequence;
};
