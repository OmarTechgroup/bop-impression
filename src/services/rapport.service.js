/**
 * Rapports et tableau de bord.
 * Revenus = CA des commandes non annulées (date de création) ; dépenses = dépenses actives (date de dépense) ;
 * encaissé net = encaissements − remboursements (mouvements annulés exclus). Dakar = UTC : jours en UTC.
 */
const { Op, col, where: sqlWhere } = require('sequelize');
const { ownScope, isGlobal, ROLES } = require('../config/permissions');

const db = () => require('../models');

const JOUR = 86400000;
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const debut = (s) => new Date(`${s}T00:00:00Z`);
const finExclue = (s) => new Date(debut(s).getTime() + JOUR);
const ajouterJours = (s, n) => iso(debut(s).getTime() + n * JOUR);
const intOrNull = (v) => Number.parseInt(v, 10) || null;
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** Période à partir de la requête : jour, semaine (lundi-dimanche), mois, ou dates libres (13 mois max). */
function lirePeriode(q = {}) {
  const valide = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '') && !Number.isNaN(Date.parse(v));
  const ref = valide(q.date) ? q.date : iso(Date.now());
  let type = ['jour', 'semaine', 'mois', 'perso'].includes(q.periode) ? q.periode : 'jour';
  if (type === 'perso' && !(valide(q.du) && valide(q.au) && q.du <= q.au)) type = 'jour';
  let du;
  let au;
  if (type === 'perso') {
    du = q.du;
    au = q.au > ajouterJours(q.du, 400) ? ajouterJours(q.du, 400) : q.au;
  } else if (type === 'semaine') {
    const jour = (debut(ref).getUTCDay() + 6) % 7; // lundi = 0
    du = ajouterJours(ref, -jour);
    au = ajouterJours(du, 6);
  } else if (type === 'mois') {
    du = `${ref.slice(0, 8)}01`;
    const d = debut(du);
    au = iso(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  } else {
    du = ref;
    au = ref;
  }
  const fmt = (s) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'UTC' }).format(debut(s));
  const libelle =
    type === 'mois'
      ? new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(debut(du))
      : du === au
        ? fmt(du)
        : `du ${fmt(du)} au ${fmt(au)}`;
  const duree = Math.round((debut(au) - debut(du)) / JOUR) + 1;
  return {
    type,
    ref,
    du,
    au,
    libelle,
    precedent: { du: ajouterJours(du, -duree), au: ajouterJours(du, -1) },
  };
}

/** Filtres autorisés selon le rôle : le caissier ne peut filtrer que ses propres opérations. */
function lireFiltres(user, q = {}) {
  return {
    siteId: isGlobal(user) ? intOrNull(q.siteId) : null,
    caisseId: intOrNull(q.caisseId),
    userId: user.role === ROLES.CAISSIER ? null : intOrNull(q.userId),
  };
}

function whereCommandes(user, f) {
  const w = { ...ownScope(user, { ownerColumn: 'userId' }) };
  if (f.siteId) w.siteId = f.siteId;
  if (f.caisseId) w.caisseId = f.caisseId;
  if (f.userId) w.userId = f.userId;
  return w;
}

function whereDepenses(user, f) {
  return whereCommandes(user, f);
}

/** Mouvements : la portée passe par la session (site, caisse) et par l'auteur du mouvement. */
function whereMouvements(user, f) {
  const mvt = {};
  const session = {};
  if (user.role === ROLES.CAISSIER) mvt.userId = user.id;
  if (user.role === ROLES.GERANT) session.siteId = user.siteId;
  if (f.userId) mvt.userId = f.userId;
  if (f.siteId) session.siteId = f.siteId;
  if (f.caisseId) session.caisseId = f.caisseId;
  return { mvt, session };
}

function whereSessions(user, f) {
  const w = {};
  if (user.role === ROLES.CAISSIER) w.userId = user.id;
  if (user.role === ROLES.GERANT) w.siteId = user.siteId;
  if (f.siteId) w.siteId = f.siteId;
  if (f.caisseId) w.caisseId = f.caisseId;
  if (f.userId) w.userId = f.userId;
  return w;
}

const plage = (du, au) => ({ [Op.gte]: debut(du), [Op.lt]: finExclue(au) });

async function chargerCommandes(user, f, du, au, { lignes = false } = {}) {
  const { Commande, CommandeLigne } = db();
  return Commande.findAll({
    where: { ...whereCommandes(user, f), createdAt: plage(du, au), statut: { [Op.ne]: 'ANNULEE' } },
    attributes: ['id', 'total', 'totalBase', 'montantPaye', 'statut', 'createdAt', 'userId', 'caisseId', 'siteId'],
    include: lignes
      ? [
          {
            model: CommandeLigne,
            as: 'lignes',
            attributes: ['varianteId', 'designation', 'quantite', 'surface', 'modeTarif', 'unite', 'total'],
          },
        ]
      : [],
  });
}

async function chargerMouvements(user, f, du, au) {
  const { Mouvement, SessionCaisse, Caisse, ModePaiement, User } = db();
  const w = whereMouvements(user, f);
  return Mouvement.findAll({
    where: { ...w.mvt, type: ['ENCAISSEMENT', 'REMBOURSEMENT'], annule: false, createdAt: plage(du, au) },
    attributes: ['id', 'type', 'sens', 'montant', 'createdAt', 'userId', 'modePaiementId'],
    include: [
      {
        model: SessionCaisse,
        as: 'session',
        where: w.session,
        attributes: ['id', 'caisseId', 'siteId'],
        include: [{ model: Caisse, as: 'caisse', attributes: ['id', 'code', 'libelle'] }],
      },
      { model: ModePaiement, as: 'mode', attributes: ['code', 'libelle', 'ordre'] },
      { model: User, as: 'user', attributes: ['id', 'prenom', 'nom'] },
    ],
  });
}

async function chargerDepenses(user, f, du, au) {
  const { Depense, CategorieDepense } = db();
  return Depense.findAll({
    where: { ...whereDepenses(user, f), statut: 'ACTIVE', dateDepense: { [Op.gte]: du, [Op.lte]: au } },
    attributes: ['id', 'montant', 'dateDepense', 'categorieId'],
    include: [{ model: CategorieDepense, as: 'categorie', attributes: ['id', 'nom', 'compte'] }],
  });
}

function sommeMouvements(mouvements, cle, libelle) {
  const m = new Map();
  for (const x of mouvements) {
    const k = cle(x);
    const cur = m.get(k) || { cle: k, libelle: libelle(x), montant: 0, nombre: 0 };
    cur.montant += x.sens * x.montant;
    if (x.type === 'ENCAISSEMENT') cur.nombre += 1;
    m.set(k, cur);
  }
  return [...m.values()].sort((a, b) => b.montant - a.montant);
}

function topPrestations(commandes) {
  const m = new Map();
  let ca = 0;
  for (const c of commandes) {
    for (const l of c.lignes || []) {
      const k = l.varianteId ? `v${l.varianteId}` : `l:${l.designation}`;
      const cur = m.get(k) || {
        designation: l.designation,
        quantite: 0,
        surface: 0,
        ca: 0,
        unite: l.unite,
        m2: l.modeTarif === 'M2',
      };
      cur.quantite += l.quantite;
      if (l.modeTarif === 'M2') cur.surface += (Number(l.surface) || 0) * l.quantite;
      cur.ca += l.total;
      ca += l.total;
      m.set(k, cur);
    }
  }
  return [...m.values()]
    .map((x) => ({ ...x, surface: Math.round(x.surface * 100) / 100, part: ca ? Math.round((x.ca / ca) * 100) : 0 }))
    .sort((a, b) => b.ca - a.ca);
}

function depensesParCategorie(depenses) {
  const m = new Map();
  for (const d of depenses) {
    const cur = m.get(d.categorieId) || {
      id: d.categorieId,
      nom: d.categorie.nom,
      compte: d.categorie.compte,
      montant: 0,
      nombre: 0,
    };
    cur.montant += d.montant;
    cur.nombre += 1;
    m.set(d.categorieId, cur);
  }
  return [...m.values()].sort((a, b) => b.montant - a.montant);
}

/** Indicateurs d'une période. */
async function synthese(user, f, du, au, { details = true } = {}) {
  const { SessionCaisse, Caisse, User } = db();
  const [commandes, mouvements, depenses] = await Promise.all([
    chargerCommandes(user, f, du, au, { lignes: details }),
    chargerMouvements(user, f, du, au),
    chargerDepenses(user, f, du, au),
  ]);
  const ca = commandes.reduce((s, c) => s + c.total, 0);
  const encaisse = mouvements.filter((m) => m.sens > 0).reduce((s, m) => s + m.montant, 0);
  const rembourse = mouvements.filter((m) => m.sens < 0).reduce((s, m) => s + m.montant, 0);
  const totalDepenses = depenses.reduce((s, d) => s + d.montant, 0);
  const res = {
    du,
    au,
    ca,
    nbCommandes: commandes.length,
    panierMoyen: commandes.length ? Math.round(ca / commandes.length) : 0,
    remises: commandes.reduce((s, c) => s + Math.max(0, c.totalBase - c.total), 0),
    encaisse,
    rembourse,
    encaisseNet: encaisse - rembourse,
    depenses: totalDepenses,
    benefice: ca - totalDepenses,
    marge: ca ? Math.round(((ca - totalDepenses) / ca) * 1000) / 10 : 0,
    resteARecouvrer: commandes.reduce((s, c) => s + Math.max(0, c.total - c.montantPaye), 0),
    tauxEncaissement: ca ? Math.min(100, Math.round(((encaisse - rembourse) / ca) * 100)) : 0,
    parMode: sommeMouvements(
      mouvements,
      (m) => m.mode.code,
      (m) => m.mode.libelle,
    ),
  };
  if (!details) return res;
  res.parCaisse = sommeMouvements(
    mouvements,
    (m) => m.session.caisseId,
    (m) => `${m.session.caisse.code} · ${m.session.caisse.libelle}`,
  );
  res.parUtilisateur = sommeMouvements(
    mouvements,
    (m) => m.userId,
    (m) => `${m.user.prenom} ${m.user.nom}`.trim(),
  );
  res.depParCategorie = depensesParCategorie(depenses);
  res.top = topPrestations(commandes);
  res.ecarts = await SessionCaisse.findAll({
    where: { ...whereSessions(user, f), clotureLe: plage(du, au), ecart: { [Op.ne]: 0 } },
    include: [
      { model: Caisse, as: 'caisse', attributes: ['code', 'libelle'] },
      { model: User, as: 'caissier', attributes: ['prenom', 'nom'] },
    ],
    order: [['clotureLe', 'ASC']],
  });
  return res;
}

/** Série temporelle (jour ou mois) : ventes, encaissé net, dépenses, bénéfice. */
async function serie(user, f, du, au, granularite = 'jour') {
  const [commandes, mouvements, depenses] = await Promise.all([
    chargerCommandes(user, f, du, au),
    chargerMouvements(user, f, du, au),
    chargerDepenses(user, f, du, au),
  ]);
  const cle = (d) => (granularite === 'mois' ? iso(d).slice(0, 7) : iso(d));
  const points = new Map();
  for (let d = du; d <= au; d = ajouterJours(d, 1)) {
    const k = granularite === 'mois' ? d.slice(0, 7) : d;
    if (!points.has(k)) points.set(k, { cle: k, ventes: 0, encaisse: 0, depenses: 0 });
  }
  for (const c of commandes) points.get(cle(c.createdAt)) && (points.get(cle(c.createdAt)).ventes += c.total);
  for (const m of mouvements)
    points.get(cle(m.createdAt)) && (points.get(cle(m.createdAt)).encaisse += m.sens * m.montant);
  for (const x of depenses) {
    const k = granularite === 'mois' ? x.dateDepense.slice(0, 7) : x.dateDepense;
    if (points.has(k)) points.get(k).depenses += x.montant;
  }
  return [...points.values()].map((p) => ({
    ...p,
    benefice: p.ventes - p.depenses,
    label:
      granularite === 'mois'
        ? `${MOIS[Number(p.cle.slice(5, 7)) - 1]} ${p.cle.slice(2, 4)}`
        : new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(debut(p.cle)),
    labelCourt:
      granularite === 'mois'
        ? MOIS[Number(p.cle.slice(5, 7)) - 1]
        : new Intl.DateTimeFormat('fr-FR', { weekday: 'short', timeZone: 'UTC' }).format(debut(p.cle)).replace('.', ''),
  }));
}

/** Créances : commandes non annulées non soldées (toutes dates). */
async function creances(user, f) {
  const { Commande } = db();
  const rows = await Commande.findAll({
    where: {
      ...whereCommandes(user, f),
      statut: { [Op.ne]: 'ANNULEE' },
      [Op.and]: [sqlWhere(col('montant_paye'), Op.lt, col('total'))],
    },
    attributes: ['total', 'montantPaye'],
  });
  return { montant: rows.reduce((s, c) => s + c.total - c.montantPaye, 0), nombre: rows.length };
}

const variation = (a, b) => (b ? Math.round(((a - b) / Math.abs(b)) * 100) : null);

/** Données du tableau de bord. `q.evol` : 30j, 6m ou 12m. */
async function tableauDeBord(user, q = {}) {
  const { sequelize, SessionCaisse, Caisse, User, Commande, CommandeLigne } = db();
  const { etat } = require('./caisse.service');
  const f = lireFiltres(user, q);
  const today = iso(Date.now());
  const hier = ajouterJours(today, -1);
  const debutMois = `${today.slice(0, 8)}01`;
  const dm = debut(debutMois);
  const debutMoisPrec = iso(Date.UTC(dm.getUTCFullYear(), dm.getUTCMonth() - 1, 1));
  const finMoisPrec = ajouterJours(debutMois, -1);
  const evol = ['30j', '6m', '12m'].includes(q.evol) ? q.evol : '6m';
  const evolDu =
    evol === '30j'
      ? ajouterJours(today, -29)
      : iso(Date.UTC(dm.getUTCFullYear(), dm.getUTCMonth() - (evol === '6m' ? 5 : 11), 1));

  const [jour, veille, mois, moisPrec, evolution, semaine, dues] = await Promise.all([
    synthese(user, f, today, today, { details: false }),
    synthese(user, f, hier, hier, { details: false }),
    synthese(user, f, debutMois, today),
    chargerDepenses(user, f, debutMoisPrec, finMoisPrec),
    serie(user, f, evolDu, today, evol === '30j' ? 'jour' : 'mois'),
    serie(user, f, ajouterJours(today, -6), today, 'jour'),
    creances(user, f),
  ]);

  // Caisses en direct
  const sw = whereSessions(user, f);
  const ouvertes = await SessionCaisse.findAll({
    where: { ...sw, statut: 'OUVERTE' },
    include: [
      { model: Caisse, as: 'caisse' },
      { model: User, as: 'caissier', attributes: ['prenom', 'nom'] },
    ],
    order: [['ouvertLe', 'ASC']],
  });
  const caisses = [];
  for (const s of ouvertes) {
    const e = await etat(s);
    caisses.push({ session: s, especes: e.especesTheoriques, plafond: s.caisse.plafondEspeces });
  }
  const aValider =
    user.role === ROLES.CAISSIER
      ? []
      : await SessionCaisse.findAll({
          where: { ...sw, statut: 'CLOTUREE' },
          include: [{ model: Caisse, as: 'caisse' }],
          order: [['clotureLe', 'DESC']],
          limit: 3,
        });

  // Commandes à suivre : en cours ou prêtes, livraison la plus proche d'abord
  const aSuivre = await Commande.findAll({
    where: { ...whereCommandes(user, f), statut: ['EN_COURS', 'PRETE'] },
    // separate : lignes chargées à part (pas de sous-requête, le tri littéral reste sur la requête principale).
    include: [
      { model: CommandeLigne, as: 'lignes', attributes: ['commandeId', 'designation', 'quantite'], separate: true },
    ],
    order: [
      [sequelize.literal('`Commande`.`date_livraison` IS NULL'), 'ASC'],
      ['dateLivraison', 'ASC'],
      ['createdAt', 'ASC'],
    ],
    limit: 6,
  });
  const enAttente = await Commande.count({ where: { ...whereCommandes(user, f), statut: ['EN_COURS', 'PRETE'] } });

  const precParCat = new Map(depensesParCategorie(moisPrec).map((c) => [c.id, c.montant]));
  const totalPrec = moisPrec.reduce((s, d) => s + d.montant, 0);

  return {
    filtres: f,
    evol,
    jour: { ...jour, variationCa: variation(jour.ca, veille.ca), enAttente },
    caisses,
    soldeCaisses: caisses.reduce((s, c) => s + c.especes, 0),
    aValider,
    creances: dues,
    mois: {
      ...mois,
      depParCategorie: mois.depParCategorie.map((c) => ({
        ...c,
        variation: variation(c.montant, precParCat.get(c.id) || 0),
      })),
      variationDepenses: variation(mois.depenses, totalPrec),
      libelle: new Intl.DateTimeFormat('fr-FR', { month: 'long', timeZone: 'UTC' }).format(dm),
    },
    evolution,
    evolutionTotaux: {
      ventes: evolution.reduce((s, p) => s + p.ventes, 0),
      depenses: evolution.reduce((s, p) => s + p.depenses, 0),
      benefice: evolution.reduce((s, p) => s + p.benefice, 0),
    },
    semaine,
    aSuivre,
  };
}

module.exports = {
  lirePeriode,
  lireFiltres,
  synthese,
  serie,
  creances,
  tableauDeBord,
  _internals: { iso, ajouterJours },
};
