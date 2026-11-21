/**
 * Dépenses : payées depuis la caisse ouverte (mouvement DEPENSE) ou hors caisse (banque, mobile money du gérant…).
 * Justificatif : photo ou PDF, contrôlé par sa signature, stocké hors du dossier public.
 */
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { Op } = require('sequelize');
const { ownScope, isGlobal, ROLES } = require('../config/permissions');
const { parseFCFA, formatFCFA } = require('../utils/money');
const env = require('../config/env');

const db = () => require('../models');

class DepenseError extends Error {
  constructor(errors, status = 422) {
    super(typeof errors === 'string' ? errors : 'Dépense invalide');
    this.errors = typeof errors === 'string' ? { _form: errors } : errors;
    this.status = status;
  }
}

const MAX_JUSTIFICATIF = 5 * 1024 * 1024;

/** Types acceptés, reconnus à leurs premiers octets (le type annoncé par le navigateur ne compte pas). */
const SIGNATURES = [
  { type: 'image/jpeg', ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    type: 'image/png',
    ext: 'png',
    test: (b) => b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  },
  {
    type: 'image/webp',
    ext: 'webp',
    test: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  },
  { type: 'application/pdf', ext: 'pdf', test: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
];

function dossierJustificatifs() {
  return path.join(env.storageDir, 'justificatifs');
}

function identifierFichier(file) {
  if (!file || !file.buffer || !file.size) return null;
  if (file.size > MAX_JUSTIFICATIF) throw new DepenseError({ justificatif: 'Fichier trop lourd (5 Mo maximum)' });
  const sig = SIGNATURES.find((s) => s.test(file.buffer));
  if (!sig) throw new DepenseError({ justificatif: 'Format accepté : photo (JPEG, PNG, WebP) ou PDF' });
  return sig;
}

async function enregistrerFichier(file, sig) {
  const nom = `${crypto.randomBytes(16).toString('hex')}.${sig.ext}`;
  await fs.mkdir(dossierJustificatifs(), { recursive: true });
  await fs.writeFile(path.join(dossierJustificatifs(), nom), file.buffer, { flag: 'wx' });
  return nom;
}

function cheminJustificatif(depense) {
  if (!depense.justificatif || !/^[a-f0-9]{32}\.(jpg|png|webp|pdf)$/.test(depense.justificatif)) return null;
  return path.join(dossierJustificatifs(), depense.justificatif);
}

function depenseScope(user) {
  return ownScope(user, { ownerColumn: 'userId' });
}

const aujourdhui = () => new Date().toISOString().slice(0, 10);

function lireFormulaire(body) {
  const errors = {};
  const libelle = String(body.libelle || '')
    .trim()
    .slice(0, 200);
  if (!libelle) errors.libelle = 'Libellé obligatoire';
  const montant = parseFCFA(body.montant);
  if (!montant || montant <= 0) errors.montant = 'Saisissez un montant supérieur à 0';
  const categorieId = Number.parseInt(body.categorieId, 10) || null;
  if (!categorieId) errors.categorieId = 'Choisissez une catégorie';
  let dateDepense = String(body.dateDepense || '').trim() || aujourdhui();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateDepense) || Number.isNaN(Date.parse(dateDepense)))
    errors.dateDepense = 'Date invalide';
  else if (dateDepense > aujourdhui()) errors.dateDepense = 'La date ne peut pas être dans le futur';
  const source = body.source === 'HORS_CAISSE' ? 'HORS_CAISSE' : 'CAISSE';
  const modePaiementId = Number.parseInt(body.modePaiementId, 10) || null;
  if (!modePaiementId) errors.modePaiementId = 'Choisissez un mode de paiement';
  return {
    errors,
    data: {
      libelle,
      montant,
      categorieId,
      dateDepense,
      source,
      modePaiementId,
      fournisseur:
        String(body.fournisseur || '')
          .trim()
          .slice(0, 160) || null,
    },
  };
}

async function numeroter(transaction, site) {
  const { Sequence } = db();
  const annee = new Date().getFullYear();
  const n = await Sequence.prochain({ siteId: site.id, type: 'DEP', annee, transaction });
  return `DEP-${site.code}-${annee}-${String(n).padStart(5, '0')}`;
}

async function creer(user, body, file) {
  const { sequelize, Depense, CategorieDepense, ModePaiement, Mouvement, Site, SessionCaisse } = db();
  const { errors, data } = lireFormulaire(body);
  let sig = null;
  try {
    sig = identifierFichier(file);
  } catch (err) {
    Object.assign(errors, err.errors);
  }
  if (data.categorieId && !(await CategorieDepense.findOne({ where: { id: data.categorieId, actif: true } })))
    errors.categorieId = 'Catégorie introuvable';
  const mode = data.modePaiementId
    ? await ModePaiement.findOne({ where: { id: data.modePaiementId, actif: true } })
    : null;
  if (data.modePaiementId && !mode) errors.modePaiementId = 'Mode de paiement introuvable';
  if (Object.keys(errors).length) throw new DepenseError(errors);

  const nomFichier = sig ? await enregistrerFichier(file, sig) : null;
  try {
    return await sequelize.transaction(async (transaction) => {
      let session = null;
      let siteId;
      if (data.source === 'CAISSE') {
        session = await SessionCaisse.findOne({
          where: { userOuvertId: user.id },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!session)
          throw new DepenseError({
            source: 'Aucune caisse ouverte : ouvrez votre caisse ou choisissez « hors caisse »',
          });
        siteId = session.siteId;
        if (mode.estEspeces) {
          const { etat } = require('./caisse.service');
          const { especesTheoriques } = await etat(session, { transaction });
          if (data.montant > especesTheoriques)
            throw new DepenseError({ montant: `Espèces insuffisantes en caisse (${formatFCFA(especesTheoriques)})` });
        }
      } else {
        siteId = user.siteId || Number.parseInt(body.siteId, 10) || null;
      }
      const site = siteId ? await Site.findByPk(siteId, { transaction }) : null;
      if (!site) throw new DepenseError({ siteId: 'Choisissez le site' });
      const numero = await numeroter(transaction, site);
      let mouvement = null;
      if (session) {
        mouvement = await Mouvement.create(
          {
            sessionId: session.id,
            type: 'DEPENSE',
            sens: -1,
            montant: data.montant,
            modePaiementId: mode.id,
            estEspeces: mode.estEspeces,
            motif: data.libelle.slice(0, 255),
            reference: numero,
            userId: user.id,
          },
          { transaction },
        );
      }
      return Depense.create(
        {
          ...data,
          numero,
          siteId: site.id,
          userId: user.id,
          caisseId: session ? session.caisseId : null,
          sessionId: session ? session.id : null,
          mouvementId: mouvement ? mouvement.id : null,
          justificatif: nomFichier,
          justificatifType: sig ? sig.type : null,
        },
        { transaction },
      );
    });
  } catch (err) {
    if (nomFichier) await fs.unlink(path.join(dossierJustificatifs(), nomFichier)).catch(() => {});
    throw err;
  }
}

/** Dépense rapide saisie depuis l'écran de caisse : enregistrée en « Divers ». */
async function depuisMouvementCaisse(transaction, { user, session, mouvement }) {
  const { Depense, CategorieDepense, Site } = db();
  const [categorie] = await CategorieDepense.findOrCreate({
    where: { code: 'DIVERS' },
    defaults: { nom: 'Divers', compte: '658', ordre: 99 },
    transaction,
  });
  const site = await Site.findByPk(session.siteId, { transaction });
  return Depense.create(
    {
      numero: await numeroter(transaction, site),
      siteId: site.id,
      userId: user.id,
      categorieId: categorie.id,
      libelle: mouvement.motif || 'Dépense de caisse',
      montant: mouvement.montant,
      dateDepense: aujourdhui(),
      source: 'CAISSE',
      caisseId: session.caisseId,
      sessionId: session.id,
      mouvementId: mouvement.id,
      modePaiementId: mouvement.modePaiementId,
    },
    { transaction },
  );
}

async function charger(user, id) {
  const { Depense } = db();
  const depense = await Depense.findOne({ where: { id, ...depenseScope(user) } });
  if (!depense) throw new DepenseError('Dépense introuvable', 404);
  return depense;
}

async function annuler(user, id, motifSaisi) {
  const motif = String(motifSaisi || '')
    .trim()
    .slice(0, 255);
  if (!motif) throw new DepenseError({ motif: "Indiquez le motif de l'annulation" });
  const depense = await charger(user, id);
  if (depense.statut !== 'ACTIVE') throw new DepenseError('Cette dépense est déjà annulée');
  if (depense.mouvementId) {
    const caisse = require('./caisse.service');
    if (depense.userId !== user.id)
      throw new DepenseError('Seule la personne qui a payé peut annuler cette dépense de caisse');
    try {
      await caisse.annulerMouvement(user, depense.sessionId, depense.mouvementId, motif);
    } catch (err) {
      if (err instanceof caisse.CaisseError) {
        throw new DepenseError(
          err.message === 'Cette session est clôturée : aucune écriture possible'
            ? 'La caisse de cette dépense est clôturée : elle ne peut plus être annulée'
            : err.message,
        );
      }
      throw err;
    }
    return depense.reload();
  }
  if (depense.userId !== user.id && ![ROLES.ADMIN, ROLES.GERANT].includes(user.role))
    throw new DepenseError("Seul l'auteur, le gérant ou l'administrateur peut annuler cette dépense");
  return depense.update({ statut: 'ANNULEE', motifAnnulation: motif });
}

function lireFiltres(query, user) {
  const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');
  return {
    categorieId: Number.parseInt(query.categorieId, 10) || '',
    siteId: isGlobal(user) ? Number.parseInt(query.siteId, 10) || '' : '',
    caisseId: Number.parseInt(query.caisseId, 10) || '',
    userId: Number.parseInt(query.userId, 10) || '',
    source: ['CAISSE', 'HORS_CAISSE'].includes(query.source) ? query.source : '',
    statut: query.statut === 'ANNULEE' ? 'ANNULEE' : query.statut === 'TOUTES' ? 'TOUTES' : '',
    q: String(query.q || '')
      .trim()
      .slice(0, 60),
    du: date(query.du),
    au: date(query.au),
  };
}

function whereFiltres(user, f) {
  const where = { ...depenseScope(user) };
  if (f.categorieId) where.categorieId = f.categorieId;
  if (f.siteId) where.siteId = f.siteId;
  if (f.caisseId) where.caisseId = f.caisseId;
  if (f.userId) where.userId = f.userId;
  if (f.source) where.source = f.source;
  if (f.statut !== 'TOUTES') where.statut = f.statut || 'ACTIVE';
  if (f.q) {
    const like = { [Op.like]: `%${f.q}%` };
    where[Op.or] = [{ libelle: like }, { fournisseur: like }, { numero: like }];
  }
  if (f.du || f.au) {
    where.dateDepense = {};
    if (f.du) where.dateDepense[Op.gte] = f.du;
    if (f.au) where.dateDepense[Op.lte] = f.au;
  }
  return where;
}

module.exports = {
  DepenseError,
  MAX_JUSTIFICATIF,
  depenseScope,
  creer,
  depuisMouvementCaisse,
  charger,
  annuler,
  cheminJustificatif,
  lireFiltres,
  whereFiltres,
  identifierFichier,
};
