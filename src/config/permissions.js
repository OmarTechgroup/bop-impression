// Rôles et permissions. Un gérant ou un caissier est limité à son site.

const ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  GERANT: 'GERANT',
  CAISSIER: 'CAISSIER',
});

const ROLE_LABELS = Object.freeze({
  ADMIN: 'Administrateur',
  GERANT: 'Gérant de site',
  CAISSIER: 'Employé',
});

const PERMISSIONS = Object.freeze({
  // L'employé d'une machine ne voit que son poste : pas de tableau de bord, de rapports globaux ni de stock.
  'dashboard.view': [ROLES.ADMIN, ROLES.GERANT],
  'users.manage': [ROLES.ADMIN],
  'sites.manage': [ROLES.ADMIN],
  'caisses.manage': [ROLES.ADMIN, ROLES.GERANT],
  'audit.view': [ROLES.ADMIN, ROLES.GERANT],
  'caisse.operate': [ROLES.ADMIN, ROLES.GERANT, ROLES.CAISSIER],
  'sessions.view': [ROLES.ADMIN, ROLES.GERANT],
  'sessions.validate': [ROLES.ADMIN, ROLES.GERANT],
  'catalogue.view': [ROLES.ADMIN, ROLES.GERANT, ROLES.CAISSIER],
  'catalogue.manage': [ROLES.ADMIN],
  'stock.view': [ROLES.ADMIN, ROLES.GERANT],
  'stock.manage': [ROLES.ADMIN, ROLES.GERANT],
  'clients.manage': [ROLES.ADMIN, ROLES.GERANT, ROLES.CAISSIER],
  'commandes.manage': [ROLES.ADMIN, ROLES.GERANT, ROLES.CAISSIER],
  'depenses.manage': [ROLES.ADMIN, ROLES.GERANT, ROLES.CAISSIER],
  'depenses.categories': [ROLES.ADMIN],
  'rapports.view': [ROLES.ADMIN, ROLES.GERANT],
  'compta.view': [ROLES.ADMIN, ROLES.GERANT],
});

/**
 * Portée des données « personnelles » (clients, commandes) :
 * admin = tout ; gérant = son site ; caissier = ce qu'il a créé.
 */
function ownScope(user, { ownerColumn = 'userId', siteColumn = 'siteId' } = {}) {
  if (!user) return { id: 0 };
  if (user.role === ROLES.ADMIN) return {};
  if (user.role === ROLES.GERANT) return { [siteColumn]: user.siteId };
  return { [ownerColumn]: user.id };
}

function can(user, permission) {
  if (!user || !user.actif) return false;
  const allowed = PERMISSIONS[permission];
  if (!allowed) throw new Error(`Permission inconnue : ${permission}`);
  return allowed.includes(user.role);
}

/** L'admin voit tous les sites ; les autres uniquement le leur. */
function isGlobal(user) {
  return Boolean(user) && user.role === ROLES.ADMIN;
}

/** Filtre Sequelize `where` limitant au site de l'utilisateur (vide pour l'admin). */
function siteScope(user, column = 'siteId') {
  return isGlobal(user) ? {} : { [column]: user.siteId };
}

function canAccessSite(user, siteId) {
  return isGlobal(user) || (user && Number(user.siteId) === Number(siteId));
}

module.exports = { ROLES, ROLE_LABELS, PERMISSIONS, can, isGlobal, siteScope, canAccessSite, ownScope };
