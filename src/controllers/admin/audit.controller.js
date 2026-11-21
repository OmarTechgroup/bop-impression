const { Op } = require('sequelize');
const { AuditLog, User, Site } = require('../../models');
const { isGlobal } = require('../../config/permissions');

const PAGE_SIZE = 50;

const ACTION_LABELS = {
  'auth.login': 'Connexion',
  'auth.login_failed': 'Échec de connexion',
  'auth.logout': 'Déconnexion',
  'user.created': 'Utilisateur créé',
  'user.updated': 'Utilisateur modifié',
  'user.activated': 'Utilisateur réactivé',
  'user.deactivated': 'Utilisateur désactivé',
  'user.password_reset': 'Mot de passe réinitialisé',
  'user.password_changed': 'Mot de passe changé',
  'site.created': 'Site créé',
  'site.updated': 'Site modifié',
  'depot.created': 'Dépôt créé',
  'depot.principal': 'Dépôt principal changé',
  'depot.toggle': 'Dépôt activé/désactivé',
  'caisse.created': 'Caisse créée',
  'caisse.updated': 'Caisse modifiée',
  'caisse.activated': 'Caisse réactivée',
  'caisse.deactivated': 'Caisse désactivée',
  'caisse.opened': 'Ouverture de caisse',
  'caisse.closed': 'Clôture de caisse',
  'caisse.validated': 'Clôture validée',
  'caisse.mouvement.encaissement': 'Encaissement',
  'caisse.mouvement.apport': 'Apport en caisse',
  'caisse.mouvement.retrait': 'Retrait de caisse',
  'caisse.mouvement.depense': 'Dépense',
  'caisse.mouvement.annulation': 'Mouvement annulé',
  'catalogue.created': 'Prestation créée',
  'catalogue.updated': 'Prestation modifiée (prix, variantes…)',
  'categorie.created': 'Catégorie créée',
  'categorie.updated': 'Catégorie modifiée',
  'stock.entree': 'Entrée en stock',
  'stock.sortie': 'Sortie de stock',
  'stock.transfert.envoye': 'Transfert envoyé',
  'stock.transfert.recu': 'Transfert réceptionné',
  'stock.transfert.annule': 'Transfert annulé',
  'stock.inventaire': 'Inventaire',
  'stock.seuil': "Seuil d'alerte modifié",
  'stock.nomenclature.ajout': 'Nomenclature : composant ajouté',
  'stock.nomenclature.supprime': 'Nomenclature : composant retiré',
  'client.created': 'Client créé',
  'client.updated': 'Client modifié',
  'client.archived': 'Client archivé',
  'commande.created': 'Commande créée',
  'commande.updated': 'Commande modifiée',
  'commande.statut': 'Statut de commande changé',
  'commande.paiement': 'Paiement de commande encaissé',
  'commande.remboursement': 'Commande remboursée',
  'commande.paiement.annule': 'Paiement de commande annulé',
  'depense.created': 'Dépense enregistrée',
  'depense.cancelled': 'Dépense annulée',
  'depense.categorie.created': 'Catégorie de dépense créée',
  'depense.categorie.updated': 'Catégorie de dépense modifiée',
  'document.emis': 'Document émis (devis, facture)',
};

const GROUPS = [
  { value: 'auth.', label: 'Connexions' },
  { value: 'user.', label: 'Utilisateurs' },
  { value: 'site.', label: 'Sites' },
  { value: 'depot.', label: 'Dépôts' },
  { value: 'caisse.', label: 'Caisses (configuration et opérations)' },
  { value: 'caisse.mouvement.', label: 'Mouvements de caisse' },
  { value: 'catalogue.', label: 'Catalogue (prix)' },
  { value: 'stock.', label: 'Stock' },
  { value: 'client.', label: 'Clients' },
  { value: 'commande.', label: 'Commandes' },
  { value: 'depense.', label: 'Dépenses' },
  { value: 'document.', label: 'Devis et factures' },
];

/** Date AAAA-MM-JJ valide, sinon null. */
const parseDay = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') && !Number.isNaN(Date.parse(v)) ? v : null);

async function index(req, res) {
  const { groupe = '', userId = '', du = '', au = '' } = req.query;
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const where = {};
  if (!isGlobal(req.user)) where.siteId = req.user.siteId;
  if (GROUPS.some((g) => g.value === groupe)) where.action = { [Op.like]: `${groupe}%` };
  if (userId) where.userId = Number(userId) || 0;
  const from = parseDay(du);
  const to = parseDay(au);
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt[Op.gte] = new Date(`${from}T00:00:00Z`);
    if (to) where.createdAt[Op.lt] = new Date(new Date(`${to}T00:00:00Z`).getTime() + 86400000);
  }

  const { rows, count } = await AuditLog.findAndCountAll({
    where,
    include: [
      { model: User, as: 'user', attributes: ['id', 'prenom', 'nom'] },
      { model: Site, as: 'site', attributes: ['id', 'nom', 'code'] },
    ],
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC'],
    ],
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });

  const users = await User.findAll({
    where: isGlobal(req.user) ? {} : { siteId: req.user.siteId },
    attributes: ['id', 'prenom', 'nom'],
    order: [['nom', 'ASC']],
  });

  res.render('pages/admin/audit/index', {
    pageTitle: 'Journal des opérations',
    logs: rows,
    total: count,
    page,
    pages: Math.max(1, Math.ceil(count / PAGE_SIZE)),
    pagination: {
      page,
      pages: Math.max(1, Math.ceil(count / PAGE_SIZE)),
      total: count,
      debut: count ? (page - 1) * PAGE_SIZE + 1 : 0,
      fin: Math.min(page * PAGE_SIZE, count),
    },
    filters: { groupe, userId, du: from || '', au: to || '' },
    groups: GROUPS,
    users,
    actionLabels: ACTION_LABELS,
  });
}

module.exports = { index, ACTION_LABELS };
