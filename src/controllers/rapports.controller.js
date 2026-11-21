const { Site, Caisse, User } = require('../models');
const rapports = require('../services/rapport.service');
const rapportPdf = require('../services/rapportPdf.service');
const { isGlobal, ROLES } = require('../config/permissions');
const { STATUT_LABELS } = require('../services/commande.service');
const { STATUT_PAIEMENT_LABELS } = require('../services/paiement.service');

async function listes(user) {
  const scopeSites = isGlobal(user) ? {} : { siteId: user.siteId };
  return {
    sites: isGlobal(user) ? await Site.findAll({ where: { actif: true }, order: [['nom', 'ASC']] }) : [],
    caisses: await Caisse.findAll({ where: scopeSites, order: [['code', 'ASC']] }),
    users:
      user.role === ROLES.CAISSIER
        ? []
        : await User.findAll({ where: scopeSites, attributes: ['id', 'prenom', 'nom'], order: [['prenom', 'ASC']] }),
  };
}

/** Libellé lisible des filtres (rappelé dans le PDF). */
function libelleFiltres(f, l, user) {
  const parts = [];
  if (user.role === ROLES.CAISSIER) parts.push(`Opérations de ${user.prenom} ${user.nom}`.trim());
  else if (!isGlobal(user)) parts.push(`Site : ${user.site ? user.site.nom : ''}`.trim());
  if (f.siteId) parts.push(`Site : ${(l.sites.find((s) => s.id === f.siteId) || {}).nom || '?'}`);
  if (f.caisseId) {
    const c = l.caisses.find((x) => x.id === f.caisseId);
    parts.push(`Caisse : ${c ? `${c.code} · ${c.libelle}` : '?'}`);
  }
  if (f.userId) {
    const u = l.users.find((x) => x.id === f.userId);
    parts.push(`Utilisateur : ${u ? `${u.prenom} ${u.nom}` : '?'}`);
  }
  return parts.join(' · ') || (isGlobal(user) ? 'Tous les sites' : '');
}

async function preparer(req) {
  const periode = rapports.lirePeriode(req.query);
  const f = rapports.lireFiltres(req.user, req.query);
  const [synthese, precedent, l] = await Promise.all([
    rapports.synthese(req.user, f, periode.du, periode.au),
    rapports.synthese(req.user, f, periode.precedent.du, periode.precedent.au, { details: false }),
    listes(req.user),
  ]);
  const jours = Math.round((new Date(periode.au) - new Date(periode.du)) / 86400000) + 1;
  const evolution =
    jours > 1 ? await rapports.serie(req.user, f, periode.du, periode.au, jours > 62 ? 'mois' : 'jour') : [];
  return { periode, filtres: f, synthese, precedent, evolution, ...l, libelleFiltres: libelleFiltres(f, l, req.user) };
}

async function index(req, res) {
  const data = await preparer(req);
  res.render('pages/rapports/index', { pageTitle: 'Rapports', ...data, query: req.query });
}

async function pdf(req, res) {
  const data = await preparer(req);
  const nom = `rapport-${data.periode.du}${data.periode.au !== data.periode.du ? `_${data.periode.au}` : ''}.pdf`;
  res.set('Content-Type', 'application/pdf');
  res.set('Content-Disposition', `${req.query.dl === '1' ? 'attachment' : 'inline'}; filename="${nom}"`);
  res.set('Cache-Control', 'private, no-store');
  rapportPdf.rendre(data, res, { auteur: `${req.user.prenom} ${req.user.nom}`.trim() });
}

async function dashboard(req, res) {
  const { alertes } = require('../services/stock.service');
  const { can } = require('../config/permissions');
  const tdb = await rapports.tableauDeBord(req.user, req.query);
  res.render('pages/home', {
    pageTitle: 'Tableau de bord',
    tdb,
    stockAlertes: can(req.user, 'stock.view') ? await alertes(req.user) : [],
    sites: isGlobal(req.user) ? await Site.findAll({ where: { actif: true }, order: [['nom', 'ASC']] }) : [],
    statutLabels: STATUT_LABELS,
    statutPaiementLabels: STATUT_PAIEMENT_LABELS,
  });
}

module.exports = { index, pdf, dashboard };
