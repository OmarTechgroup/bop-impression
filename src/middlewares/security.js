const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { csrfSync } = require('csrf-sync');

function helmetMiddleware() {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'script-src': ["'self'", 'https://www.gstatic.com'],
        'style-src': ["'self'", 'https://fonts.googleapis.com'],
        // Attributs style="" (largeurs de jauges calculées) ; les <style> et scripts en ligne restent interdits.
        'style-src-attr': ["'unsafe-inline'"],
        'font-src': ["'self'", 'https://fonts.gstatic.com'],
        'img-src': ["'self'", 'data:', 'blob:'],
        'connect-src': [
          "'self'",
          'https://fcm.googleapis.com',
          'https://firebaseinstallations.googleapis.com',
          'https://fcmregistrations.googleapis.com',
        ],
        'worker-src': ["'self'"],
        'manifest-src': ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  });
}

/** Limite globale ; une limite plus stricte sera posée sur /login au sprint 1. */
function globalRateLimit() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 600,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });
}

const { csrfSynchronisedProtection, generateToken } = csrfSync({
  getTokenFromRequest: (req) => (req.body && req.body._csrf) || req.headers['x-csrf-token'],
});

/** Expose le jeton CSRF aux vues (champ caché `_csrf` ou en-tête `X-CSRF-Token`). */
function csrfLocals(req, res, next) {
  res.locals.csrfToken = generateToken(req);
  next();
}

module.exports = {
  helmetMiddleware,
  globalRateLimit,
  csrfProtection: csrfSynchronisedProtection,
  csrfLocals,
};
