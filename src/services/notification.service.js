/**
 * Notifications : enregistrées dans l'application, puis envoyées en push (FCM) si Firebase est configuré.
 * Dans une transaction, l'envoi attend la validation (afterCommit) : pas d'alerte pour une opération annulée.
 */
const crypto = require('crypto');
const { Op } = require('sequelize');
const env = require('../config/env');
const logger = require('../config/logger');
const { ROLES } = require('../config/permissions');

const db = () => require('../models');

const pushActif = () => Boolean(env.firebase.projectId && env.firebase.clientEmail && env.firebase.privateKey);
const webPushConfig = () =>
  env.firebase.webApiKey &&
  env.firebase.projectId &&
  env.firebase.messagingSenderId &&
  env.firebase.appId &&
  env.firebase.vapidKey
    ? {
        apiKey: env.firebase.webApiKey,
        projectId: env.firebase.projectId,
        messagingSenderId: env.firebase.messagingSenderId,
        appId: env.firebase.appId,
        vapidKey: env.firebase.vapidKey,
      }
    : null;

let messaging = null;
function fcm() {
  if (!pushActif()) return null;
  if (!messaging) {
    const admin = require('firebase-admin');
    const app =
      admin.apps.find((a) => a && a.name === 'bop') ||
      admin.initializeApp(
        {
          credential: admin.credential.cert({
            projectId: env.firebase.projectId,
            clientEmail: env.firebase.clientEmail,
            privateKey: env.firebase.privateKey,
          }),
        },
        'bop',
      );
    messaging = app.messaging();
  }
  return messaging;
}

const empreinte = (jeton) => crypto.createHash('sha256').update(jeton).digest('hex');

async function inscrireAppareil(user, jeton, userAgent) {
  const { Appareil } = db();
  const t = String(jeton || '').trim();
  if (t.length < 20 || t.length > 512 || !/^[\w:.-]+$/.test(t)) throw new Error('Jeton invalide');
  const e = empreinte(t);
  const existant = await Appareil.findOne({ where: { empreinte: e } });
  const data = { userId: user.id, jeton: t, userAgent: String(userAgent || '').slice(0, 255), vuLe: new Date() };
  if (existant) return existant.update(data);
  return Appareil.create({ ...data, empreinte: e });
}

async function retirerAppareil(user, jeton) {
  const { Appareil } = db();
  await Appareil.destroy({ where: { userId: user.id, empreinte: empreinte(String(jeton || '')) } });
}

async function envoyerPush(userIds, { titre, corps, url }) {
  const m = fcm();
  if (!m) return;
  const { Appareil } = db();
  const appareils = await Appareil.findAll({ where: { userId: userIds } });
  if (!appareils.length) return;
  const lien = new URL(url || '/', env.appUrl).toString();
  const res = await m.sendEachForMulticast({
    tokens: appareils.map((a) => a.jeton),
    data: { title: titre, body: corps || '', url: url || '/' },
    webpush: { fcmOptions: { link: lien }, headers: { Urgency: 'high' } },
  });
  // Jetons expirés ou désinscrits : on les retire.
  const morts = [];
  res.responses.forEach((r, i) => {
    const code = r.error && r.error.code;
    if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token')
      morts.push(appareils[i].id);
  });
  if (morts.length) await Appareil.destroy({ where: { id: morts } });
}

/** Crée les notifications et déclenche le push. `userIds` : liste dédoublonnée automatiquement. */
async function notifier(userIds, { type, titre, corps, url }, { transaction } = {}) {
  const ids = [...new Set((userIds || []).filter(Boolean))];
  if (!ids.length) return;
  const run = async () => {
    try {
      const { Notification } = db();
      await Notification.bulkCreate(
        ids.map((userId) => ({
          userId,
          type,
          titre: String(titre).slice(0, 120),
          corps: corps ? String(corps).slice(0, 255) : null,
          url: url || null,
        })),
      );
      await envoyerPush(ids, { titre, corps, url });
    } catch (err) {
      logger.error({ err, type }, 'Échec de notification');
    }
  };
  if (transaction) transaction.afterCommit(run);
  else await run();
}

/** Gérants du site et administrateurs actifs. */
async function responsables(siteId) {
  const { User } = db();
  const users = await User.findAll({
    where: {
      actif: true,
      [Op.or]: [{ role: ROLES.ADMIN }, { role: ROLES.GERANT, siteId }],
    },
    attributes: ['id'],
  });
  return users.map((u) => u.id);
}

async function nonLues(user) {
  const { Notification } = db();
  return Notification.count({ where: { userId: user.id, luLe: null } });
}

module.exports = {
  pushActif,
  webPushConfig,
  inscrireAppareil,
  retirerAppareil,
  notifier,
  responsables,
  nonLues,
};
