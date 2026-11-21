const { can, ROLE_LABELS } = require('../config/permissions');

/** Charge l'utilisateur connecté (à chaque requête : un compte désactivé perd l'accès immédiatement). */
async function loadUser(req, res, next) {
  req.user = null;
  res.locals.can = () => false;
  if (!req.session || !req.session.userId) return next();
  try {
    const { User, Site } = require('../models');
    const user = await User.findByPk(req.session.userId, { include: [{ model: Site, as: 'site' }] });
    if (!user || !user.actif) {
      delete req.session.userId;
      return next();
    }
    req.user = user;
    res.locals.user = {
      id: user.id,
      name: user.fullName(),
      prenom: user.prenom,
      initials: user.initials(),
      role: user.role,
      roleLabel: ROLE_LABELS[user.role],
      siteName: user.site ? user.site.nom : 'Tous les sites',
    };
    res.locals.can = (permission) => can(user, permission);
    return next();
  } catch (err) {
    return next(err);
  }
}

/** N'accepte que des redirections internes (évite les redirections ouvertes). */
function safeNext(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/';
}

function requireAuth(req, res, next) {
  if (req.user) return next();
  if (req.accepts(['html', 'json']) === 'json') return res.status(401).json({ error: 'Authentification requise' });
  const target = req.method === 'GET' ? `?next=${encodeURIComponent(req.originalUrl)}` : '';
  return res.redirect(`/login${target}`);
}

const PASSWORD_CHANGE_ALLOWED = ['/compte/mot-de-passe', '/logout'];

function enforcePasswordChange(req, res, next) {
  if (req.user && req.user.mustChangePassword && !PASSWORD_CHANGE_ALLOWED.includes(req.path)) {
    return res.redirect('/compte/mot-de-passe');
  }
  return next();
}

function forbidden(req, res) {
  res.status(403);
  if (req.accepts(['html', 'json']) === 'json') return res.json({ error: 'Accès refusé' });
  return res.render('errors/500', {
    pageTitle: 'Accès refusé',
    status: 403,
    message: "Vous n'avez pas les droits nécessaires pour cette page.",
  });
}

function requirePermission(...permissions) {
  return (req, res, next) => (permissions.some((p) => can(req.user, p)) ? next() : forbidden(req, res));
}

module.exports = { loadUser, requireAuth, enforcePasswordChange, requirePermission, safeNext, forbidden };
