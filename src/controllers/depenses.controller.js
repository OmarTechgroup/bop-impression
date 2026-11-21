const fs = require('fs');
const { Depense, CategorieDepense, ModePaiement, Site, Caisse, User, SessionCaisse } = require('../models');
const service = require('../services/depense.service');
const { fn, col, literal } = require('sequelize');
const { paginer } = require('../utils/pagination');
const audit = require('../services/audit.service');
const { isGlobal } = require('../config/permissions');

const { DepenseError } = service;

async function formLocals(req, extra) {
  return {
    categories: await CategorieDepense.findAll({
      where: { actif: true },
      order: [
        ['ordre', 'ASC'],
        ['nom', 'ASC'],
      ],
    }),
    modes: await ModePaiement.findAll({ where: { actif: true }, order: [['ordre', 'ASC']] }),
    sites: req.user.siteId ? [] : await Site.findAll({ where: { actif: true }, order: [['nom', 'ASC']] }),
    session: await SessionCaisse.findOne({
      where: { userOuvertId: req.user.id },
      include: [{ model: Caisse, as: 'caisse' }],
    }),
    errors: {},
    pageTitle: 'Nouvelle dépense',
    ...extra,
  };
}

async function newForm(req, res) {
  const locals = await formLocals(req, {});
  const especes = locals.modes.find((m) => m.estEspeces);
  res.render('pages/depenses/form', {
    ...locals,
    values: {
      source: locals.session ? 'CAISSE' : 'HORS_CAISSE',
      modePaiementId: especes ? especes.id : '',
      dateDepense: new Date().toISOString().slice(0, 10),
    },
  });
}

async function create(req, res) {
  try {
    if (req.uploadError) throw new DepenseError({ justificatif: req.uploadError });
    const depense = await service.creer(req.user, req.body, req.file);
    await audit.record(req, {
      action: 'depense.created',
      entite: 'Depense',
      entiteId: depense.id,
      siteId: depense.siteId,
      apres: { numero: depense.numero, montant: depense.montant, libelle: depense.libelle, source: depense.source },
    });
    req.flash('success', `Dépense ${depense.numero} enregistrée.`);
    return res.redirect(`/depenses/${depense.id}`);
  } catch (err) {
    if (!(err instanceof DepenseError)) throw err;
    return res
      .status(422)
      .render('pages/depenses/form', await formLocals(req, { values: req.body, errors: err.errors }));
  }
}

async function index(req, res) {
  const f = service.lireFiltres(req.query, req.user);
  const where = service.whereFiltres(req.user, f);
  const { rows: depenses, pagination } = await paginer(req.query, ({ limit, offset }) =>
    Depense.findAndCountAll({
      where,
      include: [
        { model: CategorieDepense, as: 'categorie' },
        { model: User, as: 'user', attributes: ['prenom', 'nom'] },
        { model: Caisse, as: 'caisse', attributes: ['code', 'libelle'] },
        { model: Site, as: 'site', attributes: ['nom'] },
        { model: ModePaiement, as: 'mode', attributes: ['libelle'] },
      ],
      order: [
        ['dateDepense', 'DESC'],
        ['id', 'DESC'],
      ],
      limit,
      offset,
      distinct: true,
    }),
  );
  // Répartition et indicateurs sur toutes les dépenses actives du filtre
  const actives = { ...where, statut: 'ACTIVE' };
  const groupes = await Depense.findAll({
    where: actives,
    attributes: ['categorieId', [fn('SUM', col('montant')), 'montant'], [fn('COUNT', literal('*')), 'nombre']],
    group: ['categorieId'],
    raw: true,
  });
  const noms = new Map((await CategorieDepense.findAll({ attributes: ['id', 'nom'] })).map((c) => [c.id, c.nom]));
  const parCategorie = groupes
    .map((g) => ({
      nom: noms.get(g.categorieId) || '—',
      montant: Number(g.montant) || 0,
      nombre: Number(g.nombre) || 0,
    }))
    .sort((x, y) => y.montant - x.montant);
  const total = parCategorie.reduce((t, c) => t + c.montant, 0);
  const nombre = parCategorie.reduce((t, c) => t + c.nombre, 0);
  const caisse = Number(await Depense.sum('montant', { where: { ...actives, source: 'CAISSE' } })) || 0;
  const scopeSites = isGlobal(req.user) ? {} : { siteId: req.user.siteId };
  res.render('pages/depenses/index', {
    pageTitle: 'Dépenses',
    depenses,
    filters: f,
    total,
    parCategorie,
    pagination,
    kpi: { total, nombre, caisse, horsCaisse: total - caisse, top: parCategorie[0] || null },
    categories: await CategorieDepense.findAll({ order: [['ordre', 'ASC']] }),
    sites: isGlobal(req.user) ? await Site.findAll({ order: [['nom', 'ASC']] }) : [],
    caisses: await Caisse.findAll({ where: scopeSites, order: [['code', 'ASC']] }),
    users:
      req.user.role === 'CAISSIER'
        ? []
        : await User.findAll({ where: scopeSites, attributes: ['id', 'prenom', 'nom'], order: [['prenom', 'ASC']] }),
  });
}

async function load(req, res) {
  const depense = await Depense.findOne({
    where: { id: req.params.id, ...service.depenseScope(req.user) },
    include: [
      { model: CategorieDepense, as: 'categorie' },
      { model: User, as: 'user', attributes: ['id', 'prenom', 'nom'] },
      { model: Caisse, as: 'caisse' },
      { model: Site, as: 'site' },
      { model: ModePaiement, as: 'mode' },
      { model: SessionCaisse, as: 'session' },
    ],
  });
  if (!depense) res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
  return depense;
}

async function show(req, res) {
  const depense = await load(req, res);
  if (!depense) return;
  res.render('pages/depenses/show', { pageTitle: depense.numero, depense });
}

async function justificatif(req, res) {
  const depense = await load(req, res);
  if (!depense) return;
  const chemin = service.cheminJustificatif(depense);
  if (!chemin || !fs.existsSync(chemin)) return res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
  res.set('Content-Type', depense.justificatifType);
  res.set('Content-Disposition', `inline; filename="${depense.numero}.${chemin.split('.').pop()}"`);
  res.set('Cache-Control', 'private, no-store');
  return res.sendFile(chemin);
}

async function cancel(req, res) {
  try {
    const depense = await service.annuler(req.user, Number(req.params.id), req.body.motif);
    await audit.record(req, {
      action: 'depense.cancelled',
      entite: 'Depense',
      entiteId: depense.id,
      siteId: depense.siteId,
      apres: { numero: depense.numero, motif: req.body.motif },
    });
    req.flash('success', `Dépense ${depense.numero} annulée.`);
  } catch (err) {
    if (!(err instanceof DepenseError)) throw err;
    if (err.status === 404) return res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
    req.flash('error', Object.values(err.errors)[0]);
  }
  return res.redirect(`/depenses/${req.params.id}`);
}

// --- Catégories (admin) ---

async function categories(req, res) {
  res.render('pages/depenses/categories', {
    pageTitle: 'Catégories de dépense',
    categories: await CategorieDepense.findAll({
      order: [
        ['ordre', 'ASC'],
        ['nom', 'ASC'],
      ],
    }),
    errors: {},
    values: {},
  });
}

async function saveCategorie(req, res) {
  const id = Number.parseInt(req.params.catId, 10) || null;
  const nom = String(req.body.nom || '')
    .trim()
    .slice(0, 80);
  const compte =
    String(req.body.compte || '')
      .replace(/\D/g, '')
      .slice(0, 10) || null;
  if (!nom) {
    return res.status(422).render('pages/depenses/categories', {
      pageTitle: 'Catégories de dépense',
      categories: await CategorieDepense.findAll({
        order: [
          ['ordre', 'ASC'],
          ['nom', 'ASC'],
        ],
      }),
      errors: { nom: 'Nom obligatoire' },
      values: req.body,
    });
  }
  if (id) {
    const cat = await CategorieDepense.findByPk(id);
    if (!cat) return res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
    const avant = audit.snapshot(cat);
    await cat.update({ nom, compte, actif: req.body.actif !== '0' });
    await audit.record(req, {
      action: 'depense.categorie.updated',
      entite: 'CategorieDepense',
      entiteId: cat.id,
      avant,
      apres: audit.snapshot(cat),
    });
  } else {
    const code = `C${Date.now().toString(36).toUpperCase()}`.slice(0, 20);
    const cat = await CategorieDepense.create({ code, nom, compte, ordre: 50 });
    await audit.record(req, {
      action: 'depense.categorie.created',
      entite: 'CategorieDepense',
      entiteId: cat.id,
      apres: audit.snapshot(cat),
    });
  }
  req.flash('success', 'Catégorie enregistrée.');
  return res.redirect('/depenses/categories');
}

module.exports = { index, newForm, create, show, justificatif, cancel, categories, saveCategorie };
