const { Op } = require('sequelize');
const {
  Commande,
  CommandeLigne,
  CommandeEvenement,
  Client,
  Site,
  User,
  Caisse,
  Categorie,
  Produit,
  Variante,
  OptionProduit,
  CommandePaiement,
  ModePaiement,
  SessionCaisse,
  Document,
} = require('../models');
const paiements = require('../services/paiement.service');
const documentsService = require('../services/document.service');
const service = require('../services/commande.service');
const { paginer } = require('../utils/pagination');
const { prixDeBase, supplementOption } = require('../services/pricing.service');
const audit = require('../services/audit.service');
const { isGlobal } = require('../config/permissions');

const { CommandeError, STATUT_LABELS } = service;

/** Catalogue pour le formulaire : chaque variante porte ses deux prix et ses options. */
async function catalogueFormulaire() {
  const categories = await Categorie.findAll({
    where: { actif: true },
    include: [
      {
        model: Produit,
        as: 'produits',
        where: { actif: true },
        include: [
          { model: Variante, as: 'variantes', where: { actif: true } },
          { model: OptionProduit, as: 'options', required: false, where: { actif: true } },
        ],
      },
    ],
    order: [
      ['ordre', 'ASC'],
      [{ model: Produit, as: 'produits' }, 'nom', 'ASC'],
      [{ model: Produit, as: 'produits' }, { model: Variante, as: 'variantes' }, 'ordre', 'ASC'],
    ],
  });
  return categories.map((c) => ({
    nom: c.nom,
    items: c.produits.flatMap((p) =>
      p.variantes.map((v) => ({
        id: v.id,
        libelle: v.libelle === 'Standard' ? p.nom : `${p.nom} · ${v.libelle}`,
        modeTarif: p.modeTarif,
        unite: p.unite,
        prix: { PARTICULIER: prixDeBase(v, 'PARTICULIER'), REVENDEUR: prixDeBase(v, 'REVENDEUR') },
        options: p.options.map((o) => ({
          id: o.id,
          libelle: o.libelle,
          supplement: { PARTICULIER: supplementOption(o, 'PARTICULIER'), REVENDEUR: supplementOption(o, 'REVENDEUR') },
        })),
      })),
    ),
  }));
}

async function formLocals(req, extra) {
  const session = await SessionCaisse.findOne({
    where: { userOuvertId: req.user.id },
    include: [{ model: Caisse, as: 'caisse' }],
  });
  const qui = `${req.user.prenom} ${req.user.nom.charAt(0)}.`;
  return {
    sousPage: {
      retour: extra.item ? `/commandes/${extra.item.id}` : '/commandes',
      titre: extra.pageTitle,
      sousTitre: session ? `${session.caisse.libelle} · ${qui}` : `${qui} · caisse fermée`,
    },
    catalogue: await catalogueFormulaire(),
    clients: await Client.findAll({
      where: { ...service.clientScope(req.user), actif: true },
      order: [['nom', 'ASC']],
      limit: 500,
    }),
    sites: req.user.siteId ? [] : await Site.findAll({ where: { actif: true }, order: [['nom', 'ASC']] }),
    modes: await ModePaiement.findAll({ where: { actif: true }, order: [['ordre', 'ASC']] }),
    session,
    errors: {},
    ...extra,
  };
}

const rowsOf = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);

function lignesValues(commande) {
  return commande.lignes
    .sort((a, b) => a.ordre - b.ordre)
    .map((l) => ({
      varianteId: l.varianteId || 'libre',
      designation: l.designation,
      modeTarif: l.modeTarif,
      quantite: l.quantite,
      largeur: l.largeur,
      hauteur: l.hauteur,
      uniteMesure: l.uniteMesure || 'm',
      prixUnitaire: l.prixUnitaire,
      options: (l.options || []).map((o) => o.id),
    }));
}

async function newForm(req, res) {
  const clientId = Number.parseInt(req.query.clientId, 10) || '';
  res.render(
    'pages/commandes/form',
    await formLocals(req, { pageTitle: 'Nouvelle commande', item: null, values: { clientId, lignes: [{}] } }),
  );
}

async function create(req, res) {
  try {
    const commande = await service.creer(req.user, req.body);
    await audit.record(req, {
      action: 'commande.created',
      entite: 'Commande',
      entiteId: commande.id,
      siteId: commande.siteId,
      apres: { numero: commande.numero, total: commande.total, client: commande.clientNom },
    });
    req.flash('success', `Commande ${commande.numero} enregistrée.`);
    return res.redirect(`/commandes/${commande.id}`);
  } catch (err) {
    if (!(err instanceof CommandeError)) throw err;
    return res.status(422).render(
      'pages/commandes/form',
      await formLocals(req, {
        pageTitle: 'Nouvelle commande',
        item: null,
        values: { ...req.body, lignes: rowsOf(req.body.lignes) },
        errors: err.errors,
      }),
    );
  }
}

async function loadFull(req, res) {
  const commande = await Commande.findOne({
    where: { id: req.params.id, ...service.commandeScope(req.user) },
    include: [
      { model: CommandeLigne, as: 'lignes' },
      { model: Site, as: 'site' },
      { model: User, as: 'user', attributes: ['id', 'prenom', 'nom'] },
      { model: Caisse, as: 'caisse' },
      { model: Client, as: 'client' },
      {
        model: CommandeEvenement,
        as: 'evenements',
        include: [{ model: User, as: 'user', attributes: ['prenom', 'nom'] }],
      },
      {
        model: CommandePaiement,
        as: 'paiements',
        include: [
          { model: ModePaiement, as: 'mode' },
          { model: User, as: 'user', attributes: ['id', 'prenom', 'nom'] },
          { model: SessionCaisse, as: 'session', attributes: ['id', 'statut'] },
        ],
      },
    ],
    order: [
      [{ model: CommandeLigne, as: 'lignes' }, 'ordre', 'ASC'],
      [{ model: CommandeEvenement, as: 'evenements' }, 'id', 'ASC'],
      [{ model: CommandePaiement, as: 'paiements' }, 'id', 'ASC'],
    ],
  });
  if (!commande) res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
  return commande;
}

async function show(req, res) {
  const commande = await loadFull(req, res);
  if (!commande) return;
  res.render('pages/commandes/show', {
    pageTitle: commande.numero,
    commande,
    statutLabels: STATUT_LABELS,
    transitions: service.TRANSITIONS[commande.statut],
    modes: await ModePaiement.findAll({ where: { actif: true }, order: [['ordre', 'ASC']] }),
    session: await SessionCaisse.findOne({
      where: { userOuvertId: req.user.id },
      include: [{ model: Caisse, as: 'caisse' }],
    }),
    natureLabels: paiements.NATURE_LABELS,
    documents: await Document.findAll({ where: { commandeId: commande.id }, order: [['id', 'DESC']] }),
    docTypeLabels: documentsService.TYPE_LABELS,
    lienWhatsApp: documentsService.lienWhatsApp,
    lienPublic: documentsService.lienPublic,
    messagePartage: documentsService.messagePartage,
    statutPaiementLabels: paiements.STATUT_PAIEMENT_LABELS,
  });
}

/** Écran dédié au paiement (maquette mobile) : reste à payer, modes, historique, reçus. */
async function paiementPage(req, res) {
  const commande = await loadFull(req, res);
  if (!commande) return;
  const documents = await Document.findAll({ where: { commandeId: commande.id }, order: [['id', 'DESC']] });
  const facture = documents.find((d) => d.type === 'FACTURE' && d.statut === 'EMIS') || null;
  const recus = new Map(documents.filter((d) => d.type === 'RECU').map((d) => [d.paiementId, d]));
  const livraison = commande.dateLivraison
    ? new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(
        new Date(commande.dateLivraison),
      )
    : null;
  res.render('pages/commandes/paiement', {
    pageTitle: `Paiement · ${commande.numero}`,
    sousPage: {
      retour: `/commandes/${commande.id}`,
      titre: commande.numero,
      sousTitre: `${commande.clientNom}${livraison ? ` · livraison ${livraison}` : ''}`,
      badge: {
        texte: STATUT_LABELS[commande.statut],
        cls: {
          EN_COURS: 'bg-brand-50 text-brand',
          PRETE: 'bg-accent-50 text-accent-ink',
          LIVREE: 'bg-success-50 text-success',
          ANNULEE: 'bg-slate-100 text-muted',
        }[commande.statut],
      },
    },
    commande,
    modes: await ModePaiement.findAll({ where: { actif: true }, order: [['ordre', 'ASC']] }),
    session: await SessionCaisse.findOne({
      where: { userOuvertId: req.user.id },
      include: [{ model: Caisse, as: 'caisse' }],
    }),
    natureLabels: paiements.NATURE_LABELS,
    facture,
    recus,
    lienWhatsApp: documentsService.lienWhatsApp,
  });
}

/** Encaissement, remboursement, annulation de paiement : même gestion des erreurs. */
function actionPaiement(fn, action, message) {
  return async (req, res) => {
    try {
      const { commande, paiement } = await fn(req);
      await audit.record(req, {
        action,
        entite: 'Commande',
        entiteId: commande.id,
        siteId: commande.siteId,
        apres: { numero: commande.numero, montant: paiement.montant, nature: paiement.nature, motif: req.body.motif },
      });
      req.flash('success', message(commande, paiement, res.locals.formatFCFA));
    } catch (err) {
      if (!(err instanceof CommandeError)) throw err;
      if (err.status === 404) return res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
      req.flash('error', Object.values(err.errors)[0]);
    }
    return res.redirect(`/commandes/${req.params.id}${req.body.retour === 'paiement' ? '/paiement' : ''}`);
  };
}

const payer = actionPaiement(
  (req) => paiements.encaisser(req.user, Number(req.params.id), req.body),
  'commande.paiement',
  (c, p, f) =>
    `${paiements.NATURE_LABELS[p.nature]} de ${f(p.montant)} encaissé${c.resteAPayer() ? ` · reste ${f(c.resteAPayer())}` : ' · commande payée'}.`,
);
const rembourser = actionPaiement(
  (req) => paiements.rembourser(req.user, Number(req.params.id), req.body),
  'commande.remboursement',
  (c, p, f) => `Remboursement de ${f(p.montant)} enregistré.`,
);
const annulerPaiement = actionPaiement(
  (req) => paiements.annuler(req.user, Number(req.params.id), Number(req.params.paiementId), req.body.motif),
  'commande.paiement.annule',
  (c, p, f) => `Paiement de ${f(p.montant)} annulé.`,
);

async function editForm(req, res) {
  const commande = await loadFull(req, res);
  if (!commande) return;
  if (commande.statut !== 'EN_COURS') {
    req.flash('error', 'Seule une commande « en cours » peut être modifiée.');
    return res.redirect(`/commandes/${commande.id}`);
  }
  return res.render(
    'pages/commandes/form',
    await formLocals(req, {
      pageTitle: `Modifier ${commande.numero}`,
      item: commande,
      values: { ...commande.get(), lignes: lignesValues(commande) },
    }),
  );
}

async function update(req, res) {
  try {
    const commande = await service.modifier(req.user, Number(req.params.id), req.body);
    await audit.record(req, {
      action: 'commande.updated',
      entite: 'Commande',
      entiteId: commande.id,
      siteId: commande.siteId,
      apres: { numero: commande.numero, total: commande.total },
    });
    req.flash('success', 'Commande mise à jour.');
    return res.redirect(`/commandes/${commande.id}`);
  } catch (err) {
    if (!(err instanceof CommandeError)) throw err;
    if (err.status === 404) return res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
    if (err.errors._form) {
      req.flash('error', err.errors._form);
      return res.redirect(`/commandes/${req.params.id}`);
    }
    const commande = await Commande.findByPk(req.params.id);
    return res.status(422).render(
      'pages/commandes/form',
      await formLocals(req, {
        pageTitle: `Modifier ${commande.numero}`,
        item: commande,
        values: { ...req.body, lignes: rowsOf(req.body.lignes) },
        errors: err.errors,
      }),
    );
  }
}

async function changeStatut(req, res) {
  try {
    const { commande, de, stock } = await service.changerStatut(
      req.user,
      Number(req.params.id),
      req.body.statut,
      req.body.motif,
    );
    await audit.record(req, {
      action: 'commande.statut',
      entite: 'Commande',
      entiteId: commande.id,
      siteId: commande.siteId,
      avant: { statut: de },
      apres: { statut: commande.statut, motif: req.body.motif || null },
    });
    req.flash('success', `${commande.numero} : ${STATUT_LABELS[commande.statut].toLowerCase()}.`);
    if (stock && stock.negatifs.length)
      req.flash(
        'error',
        'Stock insuffisant pour certains articles : le stock est passé en négatif, pensez à régulariser.',
      );
  } catch (err) {
    if (!(err instanceof CommandeError)) throw err;
    if (err.status === 404) return res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
    req.flash('error', Object.values(err.errors)[0]);
  }
  return res.redirect(`/commandes/${req.params.id}`);
}

async function index(req, res) {
  const f = {
    statut: STATUT_LABELS[req.query.statut] ? req.query.statut : '',
    siteId: req.query.siteId || '',
    caisseId: req.query.caisseId || '',
    userId: req.query.userId || '',
    q: String(req.query.q || '')
      .trim()
      .slice(0, 60),
    du: /^\d{4}-\d{2}-\d{2}$/.test(req.query.du || '') ? req.query.du : '',
    au: /^\d{4}-\d{2}-\d{2}$/.test(req.query.au || '') ? req.query.au : '',
    paiement: ['reste', 'payee', 'rembourser'].includes(req.query.paiement) ? req.query.paiement : '',
  };
  const where = { ...service.commandeScope(req.user) };
  if (f.statut) where.statut = f.statut;
  const { col, where: sqlWhere } = require('sequelize');
  if (f.paiement === 'reste') {
    where.statut = f.statut && f.statut !== 'ANNULEE' ? f.statut : { [Op.ne]: 'ANNULEE' };
    where[Op.and] = [sqlWhere(col('Commande.montant_paye'), Op.lt, col('Commande.total'))];
  } else if (f.paiement === 'payee') {
    where[Op.and] = [sqlWhere(col('Commande.montant_paye'), Op.gte, col('Commande.total'))];
  } else if (f.paiement === 'rembourser') {
    where.statut = 'ANNULEE';
    where.montantPaye = { [Op.gt]: 0 };
  }
  if (f.siteId && isGlobal(req.user)) where.siteId = Number(f.siteId) || 0;
  if (f.caisseId) where.caisseId = Number(f.caisseId) || 0;
  if (f.userId) where.userId = Number(f.userId) || 0;
  if (f.q) {
    const like = { [Op.like]: `%${f.q}%` };
    where[Op.or] = [{ numero: like }, { clientNom: like }, { clientTelephone: like }];
  }
  if (f.du || f.au) {
    where.createdAt = {};
    if (f.du) where.createdAt[Op.gte] = new Date(`${f.du}T00:00:00Z`);
    if (f.au) where.createdAt[Op.lt] = new Date(new Date(`${f.au}T00:00:00Z`).getTime() + 86400000);
  }
  const { rows: commandes, pagination } = await paginer(req.query, ({ limit, offset }) =>
    Commande.findAndCountAll({
      where,
      include: [
        { model: User, as: 'user', attributes: ['prenom', 'nom'] },
        { model: Caisse, as: 'caisse', attributes: ['code', 'libelle'] },
        { model: Site, as: 'site', attributes: ['nom', 'code'] },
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
  // Indicateurs sur tout le résultat filtré (pas seulement la page)
  const { literal } = require('sequelize');
  const actif = "statut <> 'ANNULEE'";
  const agg = await Commande.findOne({
    where,
    attributes: [
      [literal(`SUM(CASE WHEN ${actif} THEN 1 ELSE 0 END)`), 'nombre'],
      [literal(`SUM(CASE WHEN ${actif} THEN total ELSE 0 END)`), 'montant'],
      [literal('SUM(montant_paye)'), 'encaisse'],
      [literal(`SUM(CASE WHEN ${actif} AND total > montant_paye THEN total - montant_paye ELSE 0 END)`), 'reste'],
      [literal(`SUM(CASE WHEN ${actif} AND total > montant_paye THEN 1 ELSE 0 END)`), 'nbReste'],
      [literal("SUM(CASE WHEN statut = 'PRETE' THEN 1 ELSE 0 END)"), 'pretes'],
    ],
    raw: true,
  });
  const n = (k) => Number(agg[k]) || 0;
  const scopeSites = isGlobal(req.user) ? {} : { siteId: req.user.siteId };
  res.render('pages/commandes/index', {
    pageTitle: 'Commandes',
    commandes,
    filters: f,
    statutLabels: STATUT_LABELS,
    sites: isGlobal(req.user) ? await Site.findAll({ order: [['nom', 'ASC']] }) : [],
    caisses: await Caisse.findAll({ where: scopeSites, order: [['code', 'ASC']] }),
    users:
      req.user.role === 'CAISSIER'
        ? []
        : await User.findAll({ where: scopeSites, attributes: ['id', 'prenom', 'nom'], order: [['prenom', 'ASC']] }),
    statutPaiementLabels: paiements.STATUT_PAIEMENT_LABELS,
    totaux: {
      nombre: n('nombre'),
      montant: n('montant'),
      encaisse: n('encaisse'),
      reste: n('reste'),
      nbReste: n('nbReste'),
      pretes: n('pretes'),
    },
    pagination,
  });
}

module.exports = {
  index,
  newForm,
  create,
  show,
  paiementPage,
  editForm,
  update,
  changeStatut,
  payer,
  rembourser,
  annulerPaiement,
};
