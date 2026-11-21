const { Op, UniqueConstraintError, fn, col } = require('sequelize');
const { paginer } = require('../../utils/pagination');
const { User, Site } = require('../../models');
const schemas = require('../../validators/schemas');
const { validate } = require('../../validators/common');
const audit = require('../../services/audit.service');
const { generateTemporaryPassword } = require('../../services/password.service');
const { ROLES, ROLE_LABELS } = require('../../config/permissions');

const formLocals = async (extra) => ({
  sites: await Site.findAll({ where: { actif: true }, order: [['nom', 'ASC']] }),
  roles: Object.values(ROLES).map((r) => ({ value: r, label: ROLE_LABELS[r] })),
  errors: {},
  ...extra,
});

function uniqueErrors(err) {
  const field = err.errors && err.errors[0] && err.errors[0].path;
  if (field === 'telephone') return { telephone: 'Ce téléphone est déjà utilisé' };
  return { email: 'Cet e-mail est déjà utilisé' };
}

async function index(req, res) {
  const { q = '', role = '', siteId = '', statut = '' } = req.query;
  const where = {};
  if (q) {
    const like = { [Op.like]: `%${q}%` };
    where[Op.or] = [{ prenom: like }, { nom: like }, { email: like }, { telephone: like }];
  }
  if (Object.values(ROLES).includes(role)) where.role = role;
  if (siteId) where.siteId = Number(siteId) || null;
  if (statut === 'actif') where.actif = true;
  if (statut === 'inactif') where.actif = false;

  const { rows: users, pagination } = await paginer(req.query, ({ limit, offset }) =>
    User.findAndCountAll({
      where,
      include: [{ model: Site, as: 'site' }],
      order: [
        ['actif', 'DESC'],
        ['nom', 'ASC'],
        ['id', 'ASC'],
      ],
      limit,
      offset,
      distinct: true,
    }),
  );
  const parRole = await User.findAll({
    where: { actif: true },
    attributes: ['role', [fn('COUNT', col('id')), 'nombre']],
    group: ['role'],
    raw: true,
  });
  const nb = (r) => Number((parRole.find((x) => x.role === r) || {}).nombre) || 0;
  const debut = new Date(Date.now() - 7 * 86400000);
  res.render('pages/admin/users/index', {
    pageTitle: 'Utilisateurs',
    users,
    pagination,
    kpi: {
      actifs: parRole.reduce((t, x) => t + (Number(x.nombre) || 0), 0),
      inactifs: await User.count({ where: { actif: false } }),
      admins: nb('ADMIN'),
      gerants: nb('GERANT'),
      caissiers: nb('CAISSIER'),
      connectes: await User.count({ where: { actif: true, lastLoginAt: { [Op.gte]: debut } } }),
    },
    filters: { q, role, siteId, statut },
    sites: await Site.findAll({ order: [['nom', 'ASC']] }),
    roleLabels: ROLE_LABELS,
  });
}

async function newForm(req, res) {
  res.render('pages/admin/users/form', await formLocals({ pageTitle: 'Nouvel utilisateur', values: {}, item: null }));
}

async function create(req, res) {
  const { data, errors } = validate(schemas.user, req.body);
  if (errors) {
    return res
      .status(422)
      .render(
        'pages/admin/users/form',
        await formLocals({ pageTitle: 'Nouvel utilisateur', values: req.body, item: null, errors }),
      );
  }
  const temporaryPassword = generateTemporaryPassword();
  try {
    const user = await User.create({
      ...data,
      passwordHash: await User.hashPassword(temporaryPassword),
      mustChangePassword: true,
    });
    await audit.record(req, {
      action: 'user.created',
      entite: 'User',
      entiteId: user.id,
      siteId: user.siteId,
      apres: user,
    });
    req.flash('success', `${user.fullName()} a été créé.`, {
      secret: temporaryPassword,
      secretLabel: 'Mot de passe provisoire (affiché une seule fois, à transmettre à la personne)',
    });
    return res.redirect('/admin/utilisateurs');
  } catch (err) {
    if (!(err instanceof UniqueConstraintError)) throw err;
    return res.status(422).render(
      'pages/admin/users/form',
      await formLocals({
        pageTitle: 'Nouvel utilisateur',
        values: req.body,
        item: null,
        errors: uniqueErrors(err),
      }),
    );
  }
}

async function findOr404(req, res) {
  const user = await User.findByPk(req.params.id);
  if (!user) res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
  return user;
}

async function editForm(req, res) {
  const item = await findOr404(req, res);
  if (!item) return;
  res.render('pages/admin/users/form', await formLocals({ pageTitle: item.fullName(), values: item.get(), item }));
}

async function update(req, res) {
  const item = await findOr404(req, res);
  if (!item) return;
  const { data, errors } = validate(schemas.user, req.body);
  const rerender = async (errs) =>
    res
      .status(422)
      .render(
        'pages/admin/users/form',
        await formLocals({ pageTitle: item.fullName(), values: req.body, item, errors: errs }),
      );
  if (errors) return rerender(errors);
  if (item.id === req.user.id && data.role !== ROLES.ADMIN) {
    return rerender({ role: 'Vous ne pouvez pas retirer votre propre rôle administrateur' });
  }
  const avant = audit.snapshot(item);
  try {
    await item.update(data);
  } catch (err) {
    if (!(err instanceof UniqueConstraintError)) throw err;
    return rerender(uniqueErrors(err));
  }
  await audit.record(req, {
    action: 'user.updated',
    entite: 'User',
    entiteId: item.id,
    siteId: item.siteId,
    avant,
    apres: item,
  });
  req.flash('success', 'Utilisateur mis à jour.');
  return res.redirect('/admin/utilisateurs');
}

async function toggle(req, res) {
  const item = await findOr404(req, res);
  if (!item) return;
  if (item.id === req.user.id) {
    req.flash('error', 'Vous ne pouvez pas désactiver votre propre compte.');
    return res.redirect('/admin/utilisateurs');
  }
  await item.update({ actif: !item.actif });
  await audit.record(req, {
    action: item.actif ? 'user.activated' : 'user.deactivated',
    entite: 'User',
    entiteId: item.id,
    siteId: item.siteId,
  });
  req.flash('success', `${item.fullName()} est maintenant ${item.actif ? 'actif' : 'désactivé'}.`);
  return res.redirect('/admin/utilisateurs');
}

async function resetPassword(req, res) {
  const item = await findOr404(req, res);
  if (!item) return;
  const temporaryPassword = generateTemporaryPassword();
  await User.update(
    { passwordHash: await User.hashPassword(temporaryPassword), mustChangePassword: true },
    { where: { id: item.id } },
  );
  await audit.record(req, { action: 'user.password_reset', entite: 'User', entiteId: item.id, siteId: item.siteId });
  req.flash('success', `Mot de passe de ${item.fullName()} réinitialisé.`, {
    secret: temporaryPassword,
    secretLabel: 'Nouveau mot de passe provisoire (affiché une seule fois)',
  });
  return res.redirect('/admin/utilisateurs');
}

module.exports = { index, newForm, create, editForm, update, toggle, resetPassword };
