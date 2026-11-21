const { Op } = require('sequelize');
const { Notification } = require('../models');
const service = require('../services/notification.service');
const { paginer } = require('../utils/pagination');

async function index(req, res) {
  const { rows: notifications, pagination } = await paginer(req.query, ({ limit, offset }) =>
    Notification.findAndCountAll({
      where: { userId: req.user.id },
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      limit,
      offset,
    }),
  );
  res.render('pages/notifications/index', {
    pageTitle: 'Notifications',
    notifications,
    pagination,
    webPush: service.webPushConfig(),
  });
}

async function markAllRead(req, res) {
  await Notification.update({ luLe: new Date() }, { where: { userId: req.user.id, luLe: null } });
  return res.redirect('/notifications');
}

/** Ouvre une notification : marquée lue puis redirection vers sa page (chemin interne uniquement). */
async function open(req, res) {
  const n = /^\d+$/.test(req.params.id)
    ? await Notification.findOne({ where: { id: req.params.id, userId: req.user.id } })
    : null;
  if (!n) return res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
  if (!n.luLe) await n.update({ luLe: new Date() });
  const url = n.url && n.url.startsWith('/') && !n.url.startsWith('//') ? n.url : '/notifications';
  return res.redirect(url);
}

async function registerDevice(req, res) {
  try {
    await service.inscrireAppareil(req.user, req.body.token, req.get('user-agent'));
    return res.json({ ok: true });
  } catch (_err) {
    return res.status(422).json({ ok: false, error: 'Jeton invalide' });
  }
}

async function unregisterDevice(req, res) {
  await service.retirerAppareil(req.user, req.body.token);
  return res.json({ ok: true });
}

/** Purge des notifications lues de plus de 90 jours (appelée au démarrage et chaque jour). */
async function purger() {
  await Notification.destroy({ where: { luLe: { [Op.lt]: new Date(Date.now() - 90 * 86400000) } } });
}

module.exports = { index, markAllRead, open, registerDevice, unregisterDevice, purger };
