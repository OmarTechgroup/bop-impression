const env = require('../config/env');
const { formatAmount, formatFCFA } = require('../utils/money');

/** Variables disponibles dans toutes les vues EJS. */
function viewLocals(req, res, next) {
  res.locals.appName = env.appName;
  res.locals.assetV = env.assetVersion;
  res.locals.currentPath = req.path;
  res.locals.formatAmount = formatAmount;
  res.locals.formatFCFA = formatFCFA;
  res.locals.pageTitle = env.appName;
  if (res.locals.user === undefined) res.locals.user = null;
  if (res.locals.can === undefined) res.locals.can = () => false;
  res.locals.adminSections = res.locals.adminSections || [];
  next();
}

module.exports = { viewLocals };
