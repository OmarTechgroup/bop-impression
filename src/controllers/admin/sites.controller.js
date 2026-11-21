const { UniqueConstraintError } = require('sequelize');
const { sequelize, Site, Depot, Caisse, User } = require('../../models');
const schemas = require('../../validators/schemas');
const { validate } = require('../../validators/common');
const audit = require('../../services/audit.service');

async function index(req, res) {
  const sites = await Site.findAll({
    include: [
      { model: Depot, as: 'depots', attributes: ['id', 'actif'] },
      { model: Caisse, as: 'caisses', attributes: ['id', 'actif'] },
      { model: User, as: 'users', attributes: ['id', 'actif'] },
    ],
    order: [['nom', 'ASC']],
  });
  res.render('pages/admin/sites/index', { pageTitle: 'Sites & dépôts', sites });
}

function newForm(req, res) {
  res.render('pages/admin/sites/form', { pageTitle: 'Nouveau site', values: { tvaTaux: 18 }, item: null, errors: {} });
}

async function create(req, res) {
  const { data, errors } = validate(schemas.site, req.body);
  const rerender = (errs) =>
    res
      .status(422)
      .render('pages/admin/sites/form', { pageTitle: 'Nouveau site', values: req.body, item: null, errors: errs });
  if (errors) return rerender(errors);
  try {
    const site = await sequelize.transaction(async (transaction) => {
      const created = await Site.create(data, { transaction });
      await Depot.create(
        { siteId: created.id, code: 'DP', nom: `Dépôt ${created.nom}`, estPrincipal: true },
        { transaction },
      );
      return created;
    });
    await audit.record(req, {
      action: 'site.created',
      entite: 'Site',
      entiteId: site.id,
      siteId: site.id,
      apres: site,
    });
    req.flash('success', `Site « ${site.nom} » créé avec son dépôt principal.`);
    return res.redirect(`/admin/sites/${site.id}`);
  } catch (err) {
    if (!(err instanceof UniqueConstraintError)) throw err;
    return rerender({ code: 'Ce code de site existe déjà' });
  }
}

async function loadSite(req, res) {
  const site = await Site.findByPk(req.params.id, {
    include: [{ model: Depot, as: 'depots' }],
    order: [
      [{ model: Depot, as: 'depots' }, 'estPrincipal', 'DESC'],
      [{ model: Depot, as: 'depots' }, 'nom', 'ASC'],
    ],
  });
  if (!site) res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
  return site;
}

async function editForm(req, res) {
  const item = await loadSite(req, res);
  if (!item) return;
  res.render('pages/admin/sites/form', {
    pageTitle: item.nom,
    values: item.get(),
    item,
    errors: {},
    depotValues: {},
    depotErrors: {},
  });
}

async function update(req, res) {
  const item = await loadSite(req, res);
  if (!item) return;
  const { data, errors } = validate(schemas.site, req.body);
  const rerender = (errs) =>
    res.status(422).render('pages/admin/sites/form', {
      pageTitle: item.nom,
      values: req.body,
      item,
      errors: errs,
      depotValues: {},
      depotErrors: {},
    });
  if (errors) return rerender(errors);
  const avant = audit.snapshot(item);
  try {
    await item.update(data);
  } catch (err) {
    if (!(err instanceof UniqueConstraintError)) throw err;
    return rerender({ code: 'Ce code de site existe déjà' });
  }
  await audit.record(req, {
    action: 'site.updated',
    entite: 'Site',
    entiteId: item.id,
    siteId: item.id,
    avant,
    apres: item,
  });
  req.flash('success', 'Site mis à jour.');
  return res.redirect(`/admin/sites/${item.id}`);
}

/** Un seul dépôt principal par site. */
async function setPrincipal(siteId, depotId, transaction) {
  await Depot.update({ estPrincipal: false }, { where: { siteId }, transaction });
  await Depot.update({ estPrincipal: true }, { where: { id: depotId }, transaction });
}

async function createDepot(req, res) {
  const site = await loadSite(req, res);
  if (!site) return;
  const { data, errors } = validate(schemas.depot, req.body);
  const rerender = (errs) =>
    res.status(422).render('pages/admin/sites/form', {
      pageTitle: site.nom,
      values: site.get(),
      item: site,
      errors: {},
      depotValues: req.body,
      depotErrors: errs,
    });
  if (errors) return rerender(errors);
  try {
    const depot = await sequelize.transaction(async (transaction) => {
      const created = await Depot.create({ ...data, siteId: site.id, estPrincipal: false }, { transaction });
      if (data.estPrincipal || site.depots.length === 0) await setPrincipal(site.id, created.id, transaction);
      return created;
    });
    await audit.record(req, {
      action: 'depot.created',
      entite: 'Depot',
      entiteId: depot.id,
      siteId: site.id,
      apres: depot,
    });
    req.flash('success', `Dépôt « ${depot.nom} » ajouté.`);
    return res.redirect(`/admin/sites/${site.id}`);
  } catch (err) {
    if (!(err instanceof UniqueConstraintError)) throw err;
    return rerender({ code: 'Ce code de dépôt existe déjà sur ce site' });
  }
}

async function updateDepot(req, res) {
  const depot = await Depot.findOne({ where: { id: req.params.depotId, siteId: req.params.id } });
  if (!depot) return res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
  const avant = audit.snapshot(depot);
  const action = req.body.action;

  if (action === 'principal') {
    await sequelize.transaction((t) => setPrincipal(depot.siteId, depot.id, t));
    if (!depot.actif) await depot.update({ actif: true });
    req.flash('success', `« ${depot.nom} » est maintenant le dépôt principal.`);
  } else if (action === 'toggle') {
    if (depot.estPrincipal && depot.actif) {
      req.flash('error', 'Le dépôt principal ne peut pas être désactivé : désignez-en un autre avant.');
      return res.redirect(`/admin/sites/${depot.siteId}`);
    }
    await depot.update({ actif: !depot.actif });
    req.flash('success', `Dépôt « ${depot.nom} » ${depot.actif ? 'réactivé' : 'désactivé'}.`);
  } else {
    return res.redirect(`/admin/sites/${depot.siteId}`);
  }
  await depot.reload();
  await audit.record(req, {
    action: `depot.${action}`,
    entite: 'Depot',
    entiteId: depot.id,
    siteId: depot.siteId,
    avant,
    apres: depot,
  });
  return res.redirect(`/admin/sites/${depot.siteId}`);
}

module.exports = { index, newForm, create, editForm, update, createDepot, updateDepot };
