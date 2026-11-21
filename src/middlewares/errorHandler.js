const logger = require('../config/logger');

function notFound(req, res) {
  res.status(404);
  if (req.accepts(['html', 'json']) === 'json') {
    return res.json({ error: 'Ressource introuvable' });
  }
  return res.render('errors/404', { pageTitle: 'Page introuvable' });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const status = err.status || err.statusCode || 500;
  const isCsrf = err.code === 'EBADCSRFTOKEN';

  if (status >= 500) logger.error({ err, url: req.originalUrl }, 'Erreur serveur');

  res.status(isCsrf ? 403 : status);
  const message = isCsrf
    ? 'Votre session a expiré ou le formulaire est invalide. Rechargez la page et réessayez.'
    : status >= 500
      ? 'Une erreur inattendue est survenue.'
      : err.message;

  if (req.accepts(['html', 'json']) === 'json') {
    return res.json({ error: message });
  }
  return res.render('errors/500', { pageTitle: 'Erreur', status: res.statusCode, message });
}

module.exports = { notFound, errorHandler };
