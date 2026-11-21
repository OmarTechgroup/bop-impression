const { Op, fn, literal } = require('sequelize');
const { Client, Commande, User } = require('../models');
const { clientScope, commandeScope, STATUT_LABELS } = require('../services/commande.service');
const { paginer } = require('../utils/pagination');
const { validate, z, required, optionalText, optionalEmail, optionalPhone } = require('../validators/common');
const audit = require('../services/audit.service');

const schema = z.object({
  nom: required('Nom', 160),
  telephone: optionalPhone(),
  email: optionalEmail(),
  adresse: optionalText(255),
  type: z.enum(['PARTICULIER', 'REVENDEUR'], { error: 'Type invalide' }),
  notes: optionalText(2000),
});

async function index(req, res) {
  const q = String(req.query.q || '')
    .trim()
    .slice(0, 80);
  const type = ['PARTICULIER', 'REVENDEUR'].includes(req.query.type) ? req.query.type : '';
  const where = { ...clientScope(req.user), actif: true };
  if (type) where.type = type;
  if (q) {
    const like = { [Op.like]: `%${q}%` };
    where[Op.or] = [{ nom: like }, { telephone: { [Op.like]: `%${q.replace(/\s/g, '')}%` } }, { email: like }];
  }
  const { rows: clients, pagination } = await paginer(req.query, ({ limit, offset }) =>
    Client.findAndCountAll({
      where,
      include: [{ model: User, as: 'owner', attributes: ['prenom', 'nom'] }],
      order: [
        ['nom', 'ASC'],
        ['id', 'ASC'],
      ],
      limit,
      offset,
    }),
  );
  // Indicateurs (portée de l'utilisateur, filtres appliqués)
  const debutMois = new Date();
  debutMois.setUTCDate(1);
  debutMois.setUTCHours(0, 0, 0, 0);
  const [revendeurs, nouveaux, creance] = await Promise.all([
    Client.count({ where: { ...where, type: 'REVENDEUR' } }),
    Client.count({ where: { ...where, createdAt: { [Op.gte]: debutMois } } }),
    Commande.findOne({
      where: { ...commandeScope(req.user), statut: { [Op.ne]: 'ANNULEE' } },
      include: [{ model: Client, as: 'client', where, attributes: [], required: true }],
      attributes: [
        [
          fn(
            'SUM',
            literal(
              'CASE WHEN `Commande`.`total` > `Commande`.`montant_paye` THEN `Commande`.`total` - `Commande`.`montant_paye` ELSE 0 END',
            ),
          ),
          'reste',
        ],
        [
          fn(
            'COUNT',
            literal(
              'DISTINCT CASE WHEN `Commande`.`total` > `Commande`.`montant_paye` THEN `Commande`.`client_id` END',
            ),
          ),
          'debiteurs',
        ],
      ],
      raw: true,
    }),
  ]);
  res.render('pages/clients/index', {
    pageTitle: 'Clients',
    clients,
    filters: { q, type },
    pagination,
    kpi: {
      total: pagination.total,
      revendeurs,
      nouveaux,
      creance: Number(creance && creance.reste) || 0,
      debiteurs: Number(creance && creance.debiteurs) || 0,
    },
  });
}

function newForm(req, res) {
  res.render('pages/clients/form', {
    pageTitle: 'Nouveau client',
    item: null,
    values: { type: 'PARTICULIER' },
    errors: {},
  });
}

async function load(req, res) {
  const client = await Client.findOne({ where: { id: req.params.id, ...clientScope(req.user) } });
  if (!client) res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
  return client;
}

async function save(req, res) {
  const item = req.params.id ? await load(req, res) : null;
  if (req.params.id && !item) return undefined;
  const { data, errors } = validate(schema, req.body);
  if (errors) {
    return res.status(422).render('pages/clients/form', {
      pageTitle: item ? item.nom : 'Nouveau client',
      item,
      values: req.body,
      errors,
    });
  }
  // Un administrateur n'a pas de site : son client est rattaché au premier site.
  const { Site } = require('../models');
  const siteId = item ? item.siteId : req.user.siteId || (await Site.findOne({ order: [['id', 'ASC']] })).id;
  const avant = item ? audit.snapshot(item) : null;
  const client = item ? await item.update(data) : await Client.create({ ...data, ownerId: req.user.id, siteId });
  await audit.record(req, {
    action: item ? 'client.updated' : 'client.created',
    entite: 'Client',
    entiteId: client.id,
    siteId: client.siteId,
    avant,
    apres: client,
  });
  req.flash('success', `Client « ${client.nom} » enregistré.`);
  if (req.body.retour === 'commande') return res.redirect(`/commandes/nouvelle?clientId=${client.id}`);
  return res.redirect(`/clients/${client.id}`);
}

async function show(req, res) {
  const client = await load(req, res);
  if (!client) return;
  const commandes = await Commande.findAll({
    where: { clientId: client.id },
    order: [['createdAt', 'DESC']],
    limit: 100,
  });
  const actives = commandes.filter((c) => c.statut !== 'ANNULEE');
  res.render('pages/clients/show', {
    pageTitle: client.nom,
    client,
    commandes,
    statutLabels: STATUT_LABELS,
    stats: { nombre: actives.length, total: actives.reduce((s, c) => s + c.total, 0) },
  });
}

async function editForm(req, res) {
  const item = await load(req, res);
  if (!item) return;
  res.render('pages/clients/form', { pageTitle: item.nom, item, values: item.get(), errors: {} });
}

async function archive(req, res) {
  const item = await load(req, res);
  if (!item) return;
  await item.update({ actif: false });
  await audit.record(req, { action: 'client.archived', entite: 'Client', entiteId: item.id, siteId: item.siteId });
  req.flash('success', `Client « ${item.nom} » archivé (ses commandes sont conservées).`);
  res.redirect('/clients');
}

module.exports = { index, newForm, save, show, editForm, archive };
