const logger = require('../config/logger');

const SENSITIVE = ['password', 'passwordHash', 'password_hash', 'motDePasse', '_csrf'];

/** Copie « propre » d'une instance ou d'un objet pour le journal (sans secrets). */
function snapshot(value) {
  if (!value) return null;
  const plain = typeof value.get === 'function' ? value.get({ plain: true }) : { ...value };
  for (const key of SENSITIVE) delete plain[key];
  return JSON.parse(JSON.stringify(plain));
}

/**
 * Écrit une entrée dans le journal des opérations. N'interrompt jamais l'action métier.
 * @param {import('express').Request|null} req
 * @param {{action: string, entite?: string, entiteId?: number, siteId?: number|null, avant?: object, apres?: object, userId?: number}} entry
 */
async function record(req, entry) {
  const { AuditLog } = require('../models');
  try {
    await AuditLog.create({
      userId: entry.userId ?? (req && req.user ? req.user.id : null),
      siteId: entry.siteId ?? null,
      action: entry.action,
      entite: entry.entite || null,
      entiteId: entry.entiteId || null,
      avant: snapshot(entry.avant),
      apres: snapshot(entry.apres),
      ip: req ? req.ip : null,
      userAgent: req ? String(req.get('user-agent') || '').slice(0, 255) : null,
    });
  } catch (err) {
    logger.error({ err, action: entry.action }, "Échec d'écriture du journal d'audit");
  }
}

module.exports = { record, snapshot };
