const path = require('path');

require('dotenv').config({ path: path.resolve(__dirname, '..', '..', '.env'), quiet: true });

// Dakar = UTC+0 sans heure d'été : toutes les dates sont stockées en UTC.
process.env.TZ = process.env.TZ || 'Africa/Dakar';

const toInt = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isNaN(n) ? fallback : n;
};
const toBool = (value) => ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());

const nodeEnv = process.env.NODE_ENV || 'development';

const env = {
  nodeEnv,
  isProd: nodeEnv === 'production',
  isTest: nodeEnv === 'test',
  port: toInt(process.env.PORT, 3000),
  appName: process.env.APP_NAME || 'BOP Impression',
  appUrl: process.env.APP_URL || 'http://localhost:3000',
  trustProxy: toBool(process.env.TRUST_PROXY),
  // Fichiers privés (justificatifs, factures) : hors du dossier public.
  storageDir: path.resolve(
    process.env.STORAGE_DIR ||
      (nodeEnv === 'test'
        ? path.join(require('os').tmpdir(), 'bop-gestion-test')
        : path.join(__dirname, '..', '..', 'storage')),
  ),
  logLevel: process.env.LOG_LEVEL || (nodeEnv === 'test' ? 'silent' : 'info'),
  session: {
    secret: process.env.SESSION_SECRET || '',
    store: process.env.SESSION_STORE || 'mysql',
    maxAgeHours: toInt(process.env.SESSION_MAX_AGE_HOURS, 12),
  },
  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID || '',
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL || '',
    // La clé est saisie sur une ligne dans .env : « \n » littéraux -> vrais retours à la ligne.
    privateKey: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
    webApiKey: process.env.FIREBASE_WEB_API_KEY || '',
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '',
    appId: process.env.FIREBASE_APP_ID || '',
    vapidKey: process.env.FIREBASE_VAPID_KEY || '',
  },
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: toInt(process.env.DB_PORT, 3306),
    name: process.env.DB_NAME || 'adapub_gestion',
    user: process.env.DB_USER || 'adapub',
    password: process.env.DB_PASSWORD || '',
    logging: toBool(process.env.DB_LOGGING),
  },
};

// Version des fichiers statiques (?v=) : change à chaque déploiement (ou fixée par ASSET_VERSION).
env.assetVersion = process.env.ASSET_VERSION || `${require('../../package.json').version}-${Date.now().toString(36)}`;

if (env.isProd) {
  const manquants = [];
  if (!env.session.secret || env.session.secret === 'change-moi' || env.session.secret.length < 32)
    manquants.push('SESSION_SECRET (32 caractères minimum)');
  if (!env.db.password) manquants.push('DB_PASSWORD');
  if (!/^https:\/\//.test(env.appUrl)) manquants.push('APP_URL en https://');
  if (manquants.length) throw new Error(`Configuration de production incomplète : ${manquants.join(', ')}.`);
}
if (!env.session.secret) {
  env.session.secret = 'dev-secret-non-securise';
}

module.exports = env;
