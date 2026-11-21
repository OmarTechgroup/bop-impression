const { Op, fn, col, literal } = require('sequelize');
const { SessionCaisse, Caisse, Site, User, ModePaiement, Commande, CommandeLigne } = require('../models');
const { commandeScope } = require('../services/commande.service');
const service = require('../services/caisse.service');
const { paginer } = require('../utils/pagination');
const semaine = require('../services/semaine.service');
const { STATUT_LABELS } = require('../services/commande.service');
const { STATUT_PAIEMENT_LABELS } = require('../services/paiement.service');

/** Les 5 dernières commandes de l'utilisateur (accueil de l'employé). */
function dernieresCommandes(user) {
  return Commande.findAll({
    where: commandeScope(user),
    include: [{ model: CommandeLigne, as: 'lignes', separate: true, order: [['ordre', 'ASC']] }],
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC'],
    ],
    limit: 5,
  });
}
const libellesCommandes = { statutLabels: STATUT_LABELS, statutPaiementLabels: STATUT_PAIEMENT_LABELS };
const audit = require('../services/audit.service');
const { can, isGlobal } = require('../config/permissions');

const { CaisseError, COUPURES } = service;

const TYPE_LABELS = {
  ENCAISSEMENT: 'Encaissement',
  APPORT: 'Apport',
  RETRAIT: 'Versement (remise de fonds)',
  DEPENSE: 'Dépense',
  REMBOURSEMENT: 'Remboursement',
  ANNULATION: 'Annulation',
};

const modesActifs = () => ModePaiement.findAll({ where: { actif: true }, order: [['ordre', 'ASC']] });

function handle(err, req, res, redirectTo) {
  if (!(err instanceof CaisseError)) throw err;
  if (err.status === 404) return res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
  if (err.status === 403) {
    return res.status(403).render('errors/500', { pageTitle: 'Accès refusé', status: 403, message: err.message });
  }
  req.flash('error', err.message);
  return res.redirect(redirectTo);
}

/** Écran principal : la session ouverte, ou le choix d'une caisse à ouvrir. */
async function home(req, res) {
  const session = await service.sessionOuverte(req.user);
  if (!session) {
    return res.render('pages/caisse/choisir', {
      pageTitle: 'Ma caisse',
      ouvrables: await service.caissesOuvrables(req.user),
      dernieres: await dernieresCommandes(req.user),
      ...libellesCommandes,
    });
  }
  const calc = await service.etat(session);
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const whereLivrer = {
    ...commandeScope(req.user),
    statut: ['EN_COURS', 'PRETE'],
    [Op.or]: [{ dateLivraison: { [Op.lte]: aujourdhui } }, { statut: 'PRETE' }],
  };
  const [aLivrer, nbALivrer, dernieres] = await Promise.all([
    Commande.findAll({
      where: whereLivrer,
      include: [{ model: CommandeLigne, as: 'lignes', separate: true, order: [['ordre', 'ASC']] }],
      order: [
        ['dateLivraison', 'ASC'],
        ['id', 'ASC'],
      ],
      limit: 3,
    }),
    Commande.count({ where: whereLivrer }),
    dernieresCommandes(req.user),
  ]);
  return res.render('pages/caisse/session', {
    pageTitle: session.caisse.libelle,
    mobileHero: true,
    session,
    calc,
    aLivrer,
    nbALivrer,
    dernieres,
    ...libellesCommandes,
  });
}

/** Rapport de la semaine de l'employé (sa machine) : à faire chaque samedi avant de verser l'argent. */
async function weekReport(req, res) {
  const r = await semaine.rapport(req.user, req.query.date);
  const jourCourt = (s) =>
    new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
      new Date(`${s}T00:00:00Z`),
    );
  return res.render('pages/caisse/semaine', {
    pageTitle: 'Rapport de la semaine',
    sousPage: {
      retour: '/caisse',
      titre: 'Rapport de la semaine',
      sousTitre: `${jourCourt(r.lundi)} – ${jourCourt(r.dimanche)}`,
    },
    r,
    jourCourt,
  });
}

/** Saisie d'un mouvement (encaissement libre, dépense rapide, apport, retrait). */
async function movementForm(req, res) {
  const session = await service.sessionOuverte(req.user);
  if (!session) return res.redirect('/caisse');
  const prefill = { type: req.query.type };
  if (req.query.motif) prefill.motif = String(req.query.motif).slice(0, 120);
  if (/^\d{1,10}$/.test(req.query.montant || '')) prefill.montant = req.query.montant;
  const form = req.session.mouvementForm || prefill;
  delete req.session.mouvementForm;
  return res.render('pages/caisse/mouvement', {
    pageTitle: 'Nouveau mouvement',
    sousPage: { retour: '/caisse', titre: 'Nouveau mouvement', sousTitre: session.caisse.libelle },
    session,
    modes: await modesActifs(),
    form,
  });
}

/** Tous les mouvements de la session ouverte, avec annulation. */
async function movements(req, res) {
  const session = await service.sessionOuverte(req.user);
  if (!session) return res.redirect('/caisse');
  const calc = await service.etat(session);
  return res.render('pages/caisse/mouvements', {
    pageTitle: 'Mouvements',
    sousPage: {
      retour: '/caisse',
      titre: 'Mouvements',
      sousTitre: `${session.caisse.libelle} · ${calc.mouvements.length} opération(s)`,
    },
    session,
    calc,
    typeLabels: TYPE_LABELS,
  });
}

async function openForm(req, res) {
  const caisse = await Caisse.findByPk(req.params.caisseId, { include: [{ model: Site, as: 'site' }] });
  if (!(await service.peutOuvrir(req.user, caisse))) {
    return res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
  }
  if (await service.sessionOuverte(req.user)) return res.redirect('/caisse');
  return res.render('pages/caisse/ouvrir', {
    pageTitle: `Ouvrir · ${caisse.libelle}`,
    caisse,
    coupures: COUPURES,
    fondPropose: await service.dernierFond(caisse.id),
  });
}

async function open(req, res) {
  try {
    const session = await service.ouvrir(req.user, Number(req.params.caisseId), req.body);
    await audit.record(req, {
      action: 'caisse.opened',
      entite: 'SessionCaisse',
      entiteId: session.id,
      siteId: session.siteId,
      apres: { caisseId: session.caisseId, fondInitial: session.fondInitial, comptage: session.comptageOuverture },
    });
    req.flash('success', 'Caisse ouverte. Bonne journée !');
    return res.redirect('/caisse');
  } catch (err) {
    return handle(err, req, res, `/caisse/ouvrir/${req.params.caisseId}`);
  }
}

async function addMovement(req, res) {
  const session = await service.sessionOuverte(req.user);
  if (!session) return res.redirect('/caisse');
  try {
    const m = await service.ajouterMouvement(req.user, session.id, req.body);
    delete req.session.mouvementForm;
    await audit.record(req, {
      action: `caisse.mouvement.${m.type.toLowerCase()}`,
      entite: 'Mouvement',
      entiteId: m.id,
      siteId: session.siteId,
      apres: m,
    });
    req.flash('success', `${TYPE_LABELS[m.type]} de ${res.locals.formatFCFA(m.montant)} enregistré.`);
  } catch (err) {
    req.session.mouvementForm = { ...req.body, error: err.field };
    return handle(err, req, res, '/caisse/mouvement');
  }
  return res.redirect('/caisse');
}

async function cancelMovement(req, res) {
  const session = await service.sessionOuverte(req.user);
  if (!session) return res.redirect('/caisse');
  try {
    const { origine, annulation } = await service.annulerMouvement(
      req.user,
      session.id,
      Number(req.params.id),
      req.body.motif,
    );
    await audit.record(req, {
      action: 'caisse.mouvement.annulation',
      entite: 'Mouvement',
      entiteId: origine.id,
      siteId: session.siteId,
      avant: origine,
      apres: annulation,
    });
    req.flash('success', 'Mouvement annulé par contre-passation.');
  } catch (err) {
    return handle(err, req, res, '/caisse/mouvements');
  }
  return res.redirect('/caisse/mouvements');
}

async function closeForm(req, res) {
  const session = await service.sessionOuverte(req.user);
  if (!session) return res.redirect('/caisse');
  const calc = await service.etat(session);
  return res.render('pages/caisse/cloture', {
    pageTitle: `Clôture · ${session.caisse.libelle}`,
    sousPage: {
      retour: '/caisse',
      titre: `Clôture · ${session.caisse.libelle}`,
      sousTitre: `Session de ${new Intl.DateTimeFormat('fr-FR', { timeStyle: 'short', timeZone: 'Africa/Dakar' }).format(new Date(session.ouvertLe))} · ${req.user.prenom} ${req.user.nom.charAt(0)}.`,
    },
    session,
    calc,
    coupures: COUPURES,
  });
}

async function close(req, res) {
  const session = await service.sessionOuverte(req.user);
  if (!session) return res.redirect('/caisse');
  try {
    const { ecart, horsSeuil } = await service.cloturer(req.user, session.id, req.body);
    await session.reload();
    await audit.record(req, {
      action: 'caisse.closed',
      entite: 'SessionCaisse',
      entiteId: session.id,
      siteId: session.siteId,
      apres: {
        theorique: session.theoriqueEspeces,
        reel: session.reelEspeces,
        ecart,
        justification: session.justification,
        fondLaisse: session.fondLaisse,
      },
    });
    req.flash(
      horsSeuil ? 'error' : 'success',
      horsSeuil
        ? `Caisse clôturée avec un écart de ${res.locals.formatFCFA(ecart)} : en attente de validation.`
        : `Caisse clôturée${ecart ? ` (écart de ${res.locals.formatFCFA(ecart)}, dans le seuil)` : ' : caisse juste'}.`,
    );
    return res.redirect(`/caisse/sessions/${session.id}`);
  } catch (err) {
    return handle(err, req, res, '/caisse/cloture');
  }
}

/** Une session est visible par la personne qui l'a ouverte, et par l'admin / le gérant du site. */
async function loadVisibleSession(req) {
  const session = await SessionCaisse.findByPk(req.params.id, {
    include: [
      { model: Caisse, as: 'caisse' },
      { model: Site, as: 'site' },
      { model: User, as: 'caissier', attributes: ['id', 'prenom', 'nom'] },
      { model: User, as: 'validePar', attributes: ['id', 'prenom', 'nom'] },
    ],
  });
  if (!session) return null;
  const owner = session.userId === req.user.id;
  const manager = can(req.user, 'sessions.view') && (isGlobal(req.user) || session.siteId === req.user.siteId);
  return owner || manager ? session : null;
}

async function show(req, res) {
  const session = await loadVisibleSession(req);
  if (!session) return res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
  const calc = await service.etat(session);
  return res.render('pages/caisse/detail', {
    pageTitle: `Session #${session.id}`,
    session,
    calc,
    typeLabels: TYPE_LABELS,
    coupures: COUPURES,
    canValidate:
      session.statut === 'CLOTUREE' &&
      can(req.user, 'sessions.validate') &&
      (isGlobal(req.user) || session.siteId === req.user.siteId),
  });
}

async function ticket(req, res) {
  const session = await loadVisibleSession(req);
  if (!session) return res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
  const calc = await service.etat(session);
  return res.render('pages/caisse/ticket', {
    layout: 'layouts/print',
    pageTitle: `Ticket de clôture #${session.id}`,
    session,
    calc,
    typeLabels: TYPE_LABELS,
    coupures: COUPURES,
    format: req.query.format === 'a4' ? 'a4' : 'ticket',
    backHref: `/caisse/sessions/${session.id}`,
  });
}

async function listSessions(req, res) {
  const { statut = '', caisseId = '', du = '', au = '' } = req.query;
  const where = {};
  if (!isGlobal(req.user)) where.siteId = req.user.siteId;
  if (['OUVERTE', 'CLOTUREE', 'VALIDEE'].includes(statut)) where.statut = statut;
  if (caisseId) where.caisseId = Number(caisseId) || 0;
  const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  if (day(du) || day(au)) {
    where.ouvertLe = {};
    if (day(du)) where.ouvertLe[Op.gte] = new Date(`${du}T00:00:00Z`);
    if (day(au)) where.ouvertLe[Op.lt] = new Date(new Date(`${au}T00:00:00Z`).getTime() + 86400000);
  }
  const { rows: sessions, pagination } = await paginer(req.query, ({ limit, offset }) =>
    SessionCaisse.findAndCountAll({
      where,
      include: [
        { model: Caisse, as: 'caisse', include: [{ model: Site, as: 'site' }] },
        { model: User, as: 'caissier', attributes: ['id', 'prenom', 'nom'] },
      ],
      order: [
        ['ouvertLe', 'DESC'],
        ['id', 'DESC'],
      ],
      limit,
      offset,
      distinct: true,
    }),
  );
  // Indicateurs sur tout le filtre
  const [ouvertes, aValider, ecarts] = await Promise.all([
    SessionCaisse.count({ where: { ...where, statut: 'OUVERTE' } }),
    SessionCaisse.count({ where: { ...where, statut: 'CLOTUREE' } }),
    SessionCaisse.findOne({
      where: { ...where, ecart: { [Op.ne]: 0 } },
      attributes: [
        [fn('COUNT', col('id')), 'nombre'],
        [fn('SUM', col('ecart')), 'net'],
        [fn('SUM', literal('CASE WHEN ecart < 0 THEN ecart ELSE 0 END')), 'manquants'],
      ],
      raw: true,
    }),
  ]);
  const caisses = await Caisse.findAll({
    where: isGlobal(req.user) ? {} : { siteId: req.user.siteId },
    order: [['code', 'ASC']],
  });
  res.render('pages/admin/sessions/index', {
    pageTitle: 'Sessions de caisse',
    sessions,
    caisses,
    filters: { statut, caisseId, du: day(du) || '', au: day(au) || '' },
    aValider,
    pagination,
    kpi: {
      total: pagination.total,
      ouvertes,
      aValider,
      nbEcarts: Number(ecarts && ecarts.nombre) || 0,
      ecartNet: Number(ecarts && ecarts.net) || 0,
      manquants: Number(ecarts && ecarts.manquants) || 0,
    },
  });
}

async function validate(req, res) {
  try {
    const session = await service.valider(req.user, Number(req.params.id));
    await audit.record(req, {
      action: 'caisse.validated',
      entite: 'SessionCaisse',
      entiteId: session.id,
      siteId: session.siteId,
      apres: { ecart: session.ecart, justification: session.justification },
    });
    req.flash('success', `Clôture #${session.id} validée.`);
  } catch (err) {
    return handle(err, req, res, `/caisse/sessions/${req.params.id}`);
  }
  return res.redirect(`/caisse/sessions/${req.params.id}`);
}

module.exports = {
  weekReport,
  movementForm,
  movements,
  TYPE_LABELS,
  home,
  openForm,
  open,
  addMovement,
  cancelMovement,
  closeForm,
  close,
  show,
  ticket,
  listSessions,
  validate,
};
