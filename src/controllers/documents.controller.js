const { Op, fn, col } = require('sequelize');
const { paginer } = require('../utils/pagination');
const { Document, Commande, Site, User } = require('../models');
const service = require('../services/document.service');
const pdf = require('../services/pdf.service');
const audit = require('../services/audit.service');
const { isGlobal } = require('../config/permissions');

const { DocumentError, TYPE_LABELS } = service;

const notFound = (res) => res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });

async function situation(document) {
  if (document.type !== 'FACTURE') return undefined;
  const commande = await Commande.findByPk(document.commandeId);
  return { paye: commande.montantPaye, reste: commande.resteAPayer() };
}

function envoyerPdf(res, document, { telecharger = false, options } = {}) {
  res.set('Content-Type', 'application/pdf');
  res.set('Content-Disposition', `${telecharger ? 'attachment' : 'inline'}; filename="${document.numero}.pdf"`);
  res.set('Cache-Control', 'private, no-store');
  pdf.rendre(document, res, options);
}

async function index(req, res) {
  const f = {
    type: TYPE_LABELS[req.query.type] ? req.query.type : '',
    siteId: isGlobal(req.user) ? Number.parseInt(req.query.siteId, 10) || '' : '',
    q: String(req.query.q || '')
      .trim()
      .slice(0, 60),
    du: /^\d{4}-\d{2}-\d{2}$/.test(req.query.du || '') ? req.query.du : '',
    au: /^\d{4}-\d{2}-\d{2}$/.test(req.query.au || '') ? req.query.au : '',
  };
  const where = {};
  if (f.type) where.type = f.type;
  if (f.siteId) where.siteId = f.siteId;
  if (f.du || f.au) {
    where.createdAt = {};
    if (f.du) where.createdAt[Op.gte] = new Date(`${f.du}T00:00:00Z`);
    if (f.au) where.createdAt[Op.lt] = new Date(new Date(`${f.au}T00:00:00Z`).getTime() + 86400000);
  }
  const include = service.documentInclude(req.user);
  if (f.q) {
    const like = { [Op.like]: `%${f.q}%` };
    where[Op.or] = [{ numero: like }, { '$commande.client_nom$': like }, { '$commande.numero$': like }];
  }
  const { rows: documents, pagination } = await paginer(req.query, ({ limit, offset }) =>
    Document.findAndCountAll({
      where,
      include: [
        include,
        { model: Site, as: 'site', attributes: ['nom'] },
        { model: User, as: 'user', attributes: ['prenom', 'nom'] },
      ],
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      limit,
      offset,
      distinct: true,
    }),
  );
  // Indicateurs par type et statut, sur tout le résultat filtré
  const groupes = await Document.findAll({
    where,
    include: [{ ...include, attributes: [] }],
    attributes: [
      'type',
      'statut',
      [fn('COUNT', col('Document.id')), 'nombre'],
      [fn('SUM', col('Document.montant')), 'montant'],
    ],
    group: ['Document.type', 'Document.statut'],
    raw: true,
  });
  const kpi = {
    FACTURE: { nombre: 0, montant: 0 },
    DEVIS: { nombre: 0, montant: 0 },
    RECU: { nombre: 0, montant: 0 },
    annules: 0,
  };
  for (const g of groupes) {
    if (g.statut === 'ANNULE') kpi.annules += Number(g.nombre) || 0;
    else if (kpi[g.type]) {
      kpi[g.type].nombre += Number(g.nombre) || 0;
      kpi[g.type].montant += Number(g.montant) || 0;
    }
  }
  res.render('pages/documents/index', {
    pageTitle: 'Devis & factures',
    documents,
    filters: f,
    pagination,
    kpi,
    typeLabels: TYPE_LABELS,
    sites: isGlobal(req.user) ? await Site.findAll({ order: [['nom', 'ASC']] }) : [],
    lienWhatsApp: service.lienWhatsApp,
  });
}

async function showPdf(req, res) {
  try {
    const document = await service.chargerVisible(req.user, Number(req.params.id));
    return envoyerPdf(res, document, {
      telecharger: req.query.dl === '1',
      options: { situation: await situation(document) },
    });
  } catch (err) {
    if (err instanceof DocumentError && err.status === 404) return notFound(res);
    throw err;
  }
}

/** Lien partagé (WhatsApp) : public, jeton aléatoire de 256 bits, expirant. */
async function publicPdf(req, res) {
  const document = await service.parJeton(req.params.jeton);
  if (!document)
    return res.status(404).render('errors/404', { pageTitle: 'Lien expiré ou invalide', layout: 'layouts/auth' });
  return envoyerPdf(res, document, { options: { situation: await situation(document) } });
}

async function emit(req, res) {
  try {
    const { document, nouveau } = await service.emettreManuel(req.user, Number(req.params.id), req.body.type);
    if (nouveau) {
      await audit.record(req, {
        action: 'document.emis',
        entite: 'Document',
        entiteId: document.id,
        siteId: document.siteId,
        apres: { numero: document.numero, type: document.type, montant: document.montant },
      });
      req.flash('success', `${TYPE_LABELS[document.type]} ${document.numero} émis.`);
    } else {
      req.flash('success', `La facture ${document.numero} est déjà à jour.`);
    }
  } catch (err) {
    if (!(err instanceof DocumentError || (err.name === 'Error' && err.errors))) throw err;
    if (err.status === 404) return notFound(res);
    req.flash('error', err.errors ? Object.values(err.errors)[0] : err.message);
  }
  return res.redirect(`/commandes/${req.params.id}#documents`);
}

module.exports = { index, showPdf, publicPdf, emit };
