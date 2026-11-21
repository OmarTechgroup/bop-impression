const { UniqueConstraintError } = require('sequelize');
const { Categorie, Produit, Variante, OptionProduit } = require('../models');
const catalogue = require('../services/catalogue.service');
const { prixDeBase, supplementOption, TYPES_CLIENT } = require('../services/pricing.service');
const audit = require('../services/audit.service');
const { can } = require('../config/permissions');

const MODE_LABELS = { UNITE: "À l'unité", LOT: 'Au lot', M2: 'Au m²' };

async function index(req, res) {
  const q = String(req.query.q || '').slice(0, 80);
  const categorieId = Number.parseInt(req.query.categorie, 10) || null;
  const manage = can(req.user, 'catalogue.manage');
  const inclureInactifs = manage && req.query.inactifs === '1';
  const actifs = { actif: true };
  const [prestations, tarifs, sansCout, auM2, nbCategories] = await Promise.all([
    Produit.count({ where: actifs }),
    Variante.count({ where: actifs, include: [{ model: Produit, as: 'produit', where: actifs, attributes: [] }] }),
    Variante.count({
      where: { ...actifs, coutRevient: null },
      include: [{ model: Produit, as: 'produit', where: actifs, attributes: [] }],
    }),
    Produit.count({ where: { ...actifs, modeTarif: 'M2' } }),
    Categorie.count({ where: actifs }),
  ]);
  res.render('pages/catalogue/index', {
    pageTitle: 'Catalogue',
    kpi: { prestations, tarifs, sansCout, auM2, nbCategories },
    groupes: await catalogue.rechercher({ q, categorieId, inclureInactifs }),
    categories: await Categorie.findAll({ where: manage ? {} : { actif: true }, order: [['ordre', 'ASC']] }),
    filters: { q, categorie: categorieId || '', inactifs: inclureInactifs },
    modeLabels: MODE_LABELS,
    manage,
  });
}

async function formLocals(extra) {
  return {
    categories: await Categorie.findAll({ order: [['ordre', 'ASC']] }),
    modeLabels: MODE_LABELS,
    errors: {},
    ...extra,
  };
}

/** Valeurs du formulaire à partir d'une prestation enregistrée. */
function valuesFrom(produit) {
  return {
    ...produit.get(),
    variantes: produit.variantes.map((v) => v.get()),
    options: produit.options.map((o) => o.get()),
  };
}

const loadProduit = (id) =>
  Produit.findByPk(id, {
    include: [
      { model: Variante, as: 'variantes' },
      { model: OptionProduit, as: 'options' },
    ],
    order: [[{ model: Variante, as: 'variantes' }, 'ordre', 'ASC']],
  });

async function newForm(req, res) {
  const categorieId = Number.parseInt(req.query.categorie, 10) || '';
  res.render(
    'pages/catalogue/form',
    await formLocals({
      pageTitle: 'Nouvelle prestation',
      item: null,
      values: { categorieId, modeTarif: 'UNITE', actif: true, variantes: [{ libelle: 'Standard' }], options: [] },
    }),
  );
}

async function editForm(req, res) {
  const item = await loadProduit(req.params.id);
  if (!item) return res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
  return res.render('pages/catalogue/form', await formLocals({ pageTitle: item.nom, item, values: valuesFrom(item) }));
}

async function save(req, res) {
  const item = req.params.id ? await loadProduit(req.params.id) : null;
  if (req.params.id && !item) return res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
  const rerender = async (errors) =>
    res.status(422).render(
      'pages/catalogue/form',
      await formLocals({
        pageTitle: item ? item.nom : 'Nouvelle prestation',
        item,
        values: {
          ...req.body,
          variantes: Object.values(req.body.variantes || {}),
          options: Object.values(req.body.options || {}),
        },
        errors,
      }),
    );
  let data;
  try {
    data = catalogue.lireFormulaire(req.body);
  } catch (err) {
    if (err instanceof catalogue.CatalogueError) return rerender(err.errors);
    throw err;
  }
  const avant = item ? valuesFrom(item) : null;
  let produit;
  try {
    produit = await catalogue.enregistrer(item, data);
  } catch (err) {
    if (err instanceof catalogue.CatalogueError) return rerender(err.errors);
    if (err instanceof UniqueConstraintError)
      return rerender({ nom: 'Une prestation porte déjà ce nom dans cette catégorie' });
    throw err;
  }
  const apres = valuesFrom(await loadProduit(produit.id));
  await audit.record(req, {
    action: item ? 'catalogue.updated' : 'catalogue.created',
    entite: 'Produit',
    entiteId: produit.id,
    avant,
    apres,
  });
  req.flash('success', `« ${produit.nom} » enregistré.`);
  return res.redirect(`/catalogue?categorie=${produit.categorieId}#produit-${produit.id}`);
}

async function categories(req, res) {
  res.render('pages/catalogue/categories', {
    pageTitle: 'Catégories',
    categories: await Categorie.findAll({ order: [['ordre', 'ASC']] }),
    errors: {},
  });
}

async function saveCategorie(req, res) {
  const nom = String(req.body.nom || '')
    .trim()
    .slice(0, 80);
  const ordre = Number.parseInt(req.body.ordre, 10) || 0;
  const id = Number.parseInt(req.body.id, 10) || null;
  if (!nom) {
    req.flash('error', 'Le nom de la catégorie est obligatoire.');
    return res.redirect('/catalogue/categories');
  }
  try {
    if (id) {
      const cat = await Categorie.findByPk(id);
      if (!cat) return res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
      const avant = audit.snapshot(cat);
      await cat.update({ nom, ordre, actif: req.body.actif === 'on' });
      await audit.record(req, {
        action: 'categorie.updated',
        entite: 'Categorie',
        entiteId: cat.id,
        avant,
        apres: cat,
      });
    } else {
      const cat = await Categorie.create({ nom, ordre });
      await audit.record(req, { action: 'categorie.created', entite: 'Categorie', entiteId: cat.id, apres: cat });
    }
    req.flash('success', 'Catégorie enregistrée.');
  } catch (err) {
    if (!(err instanceof UniqueConstraintError)) throw err;
    req.flash('error', 'Une catégorie porte déjà ce nom.');
  }
  return res.redirect('/catalogue/categories');
}

/** API JSON pour la saisie des commandes : variantes actives et prix selon le type de client. */
async function apiVariantes(req, res) {
  const typeClient =
    req.query.typeClient === TYPES_CLIENT.REVENDEUR ? TYPES_CLIENT.REVENDEUR : TYPES_CLIENT.PARTICULIER;
  const groupes = await catalogue.rechercher({ q: String(req.query.q || '').slice(0, 80) });
  const items = [];
  for (const g of groupes) {
    for (const p of g.produits) {
      for (const v of p.variantes) {
        items.push({
          varianteId: v.id,
          reference: v.reference,
          libelle: v.libelle === 'Standard' ? p.nom : `${p.nom} · ${v.libelle}`,
          categorie: g.categorie.nom,
          modeTarif: p.modeTarif,
          unite: p.unite,
          quantiteLot: p.quantiteLot,
          suiviStock: p.suiviStock,
          prix: prixDeBase(v, typeClient),
          options: p.options.map((o) => ({
            id: o.id,
            libelle: o.libelle,
            supplement: supplementOption(o, typeClient),
          })),
        });
      }
    }
  }
  res.json({ typeClient, items: items.slice(0, 50) });
}

module.exports = { MODE_LABELS, index, newForm, editForm, save, categories, saveCategorie, apiVariantes };
