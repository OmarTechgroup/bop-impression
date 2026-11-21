const { Op, UniqueConstraintError } = require('sequelize');
const { sequelize, Caisse, Site, User } = require('../../models');
const schemas = require('../../validators/schemas');
const { validate } = require('../../validators/common');
const audit = require('../../services/audit.service');
const { ROLES, isGlobal, siteScope, canAccessSite } = require('../../config/permissions');

/** Personnes affectables à une caisse : caissiers et gérants actifs du site. */
function assignableUsers(siteId) {
  if (!siteId) return [];
  return User.findAll({
    where: { siteId, actif: true, role: { [Op.in]: [ROLES.CAISSIER, ROLES.GERANT] } },
    order: [
      ['prenom', 'ASC'],
      ['nom', 'ASC'],
    ],
  });
}

async function formLocals(req, { values, item, errors = {}, pageTitle }) {
  const sites = isGlobal(req.user)
    ? await Site.findAll({ where: { actif: true }, order: [['nom', 'ASC']] })
    : await Site.findAll({ where: { id: req.user.siteId } });
  const siteId = item ? item.siteId : Number(values.siteId) || (isGlobal(req.user) ? sites[0]?.id : req.user.siteId);
  return {
    pageTitle,
    values,
    item,
    errors,
    sites,
    siteId,
    lockSite: !isGlobal(req.user) || Boolean(item),
    assignable: await assignableUsers(siteId),
    assignedIds: (values.caissierIds || []).map(Number),
  };
}

async function index(req, res) {
  const where = { ...siteScope(req.user) };
  if (isGlobal(req.user) && req.query.siteId) where.siteId = Number(req.query.siteId) || 0;
  const caisses = await Caisse.findAll({
    where,
    include: [
      { model: Site, as: 'site' },
      { model: User, as: 'caissiers', attributes: ['id', 'prenom', 'nom', 'actif'], through: { attributes: [] } },
    ],
    order: [
      ['actif', 'DESC'],
      [{ model: Site, as: 'site' }, 'nom', 'ASC'],
      ['code', 'ASC'],
    ],
  });
  res.render('pages/admin/caisses/index', {
    pageTitle: 'Caisses',
    caisses,
    sites: isGlobal(req.user) ? await Site.findAll({ order: [['nom', 'ASC']] }) : [],
    filters: { siteId: req.query.siteId || '' },
  });
}

async function newForm(req, res) {
  const values = { siteId: req.query.siteId, seuilEcart: 1000, caissierIds: [] };
  res.render('pages/admin/caisses/form', await formLocals(req, { values, item: null, pageTitle: 'Nouvelle caisse' }));
}

/** Vérifie que les personnes cochées sont bien affectables à ce site. */
async function validAssignees(siteId, ids) {
  if (!ids.length) return [];
  const users = await assignableUsers(siteId);
  const allowed = new Set(users.map((u) => u.id));
  return ids.every((id) => allowed.has(id)) ? ids : null;
}

async function save(req, res, item) {
  const pageTitle = item ? item.libelle : 'Nouvelle caisse';
  const { data, errors } = validate(schemas.caisse, req.body);
  const values = { ...req.body, caissierIds: [].concat(req.body.caissierIds || []) };
  const rerender = async (errs) =>
    res
      .status(422)
      .render('pages/admin/caisses/form', await formLocals(req, { values, item, errors: errs, pageTitle }));
  if (errors) return rerender(errors);

  const siteId = item ? item.siteId : isGlobal(req.user) ? data.siteId : req.user.siteId;
  if (!siteId || !canAccessSite(req.user, siteId)) return rerender({ siteId: 'Choisissez un site' });
  const assignees = await validAssignees(siteId, data.caissierIds);
  if (!assignees)
    return rerender({ caissierIds: 'Seuls les caissiers et gérants actifs de ce site peuvent être affectés' });

  const fields = {
    code: data.code,
    libelle: data.libelle,
    plafondEspeces: data.plafondEspeces,
    seuilEcart: data.seuilEcart,
  };
  const avant = item ? { ...audit.snapshot(item), caissierIds: (await item.getCaissiers()).map((u) => u.id) } : null;
  let caisse;
  try {
    caisse = await sequelize.transaction(async (transaction) => {
      const c = item
        ? await item.update(fields, { transaction })
        : await Caisse.create({ ...fields, siteId }, { transaction });
      await c.setCaissiers(assignees, { transaction });
      return c;
    });
  } catch (err) {
    if (!(err instanceof UniqueConstraintError)) throw err;
    return rerender({ code: 'Ce code de caisse existe déjà sur ce site' });
  }
  await audit.record(req, {
    action: item ? 'caisse.updated' : 'caisse.created',
    entite: 'Caisse',
    entiteId: caisse.id,
    siteId,
    avant,
    apres: { ...audit.snapshot(caisse), caissierIds: assignees },
  });
  req.flash('success', `Caisse « ${caisse.libelle} » ${item ? 'mise à jour' : 'créée'}.`);
  return res.redirect('/admin/caisses');
}

const create = (req, res) => save(req, res, null);

/** Caisse accessible à l'utilisateur, sinon 404 (on ne révèle pas l'existence d'une caisse d'un autre site). */
async function loadCaisse(req, res) {
  const caisse = await Caisse.findOne({ where: { id: req.params.id, ...siteScope(req.user) } });
  if (!caisse) res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
  return caisse;
}

async function editForm(req, res) {
  const item = await loadCaisse(req, res);
  if (!item) return;
  const caissierIds = (await item.getCaissiers()).map((u) => u.id);
  res.render(
    'pages/admin/caisses/form',
    await formLocals(req, { values: { ...item.get(), caissierIds }, item, pageTitle: item.libelle }),
  );
}

async function update(req, res) {
  const item = await loadCaisse(req, res);
  if (!item) return;
  return save(req, res, item);
}

async function toggle(req, res) {
  const item = await loadCaisse(req, res);
  if (!item) return;
  await item.update({ actif: !item.actif });
  await audit.record(req, {
    action: item.actif ? 'caisse.activated' : 'caisse.deactivated',
    entite: 'Caisse',
    entiteId: item.id,
    siteId: item.siteId,
  });
  req.flash('success', `Caisse « ${item.libelle} » ${item.actif ? 'réactivée' : 'désactivée'}.`);
  return res.redirect('/admin/caisses');
}

module.exports = { index, newForm, create, editForm, update, toggle };
