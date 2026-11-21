/**
 * Données de démonstration : 30 jours d'activité réaliste, créés par les vrais services
 * (numérotation, caisse, paiements, stock, documents et comptabilité restent cohérents),
 * puis datés jour par jour.
 *
 *   npm run db:demo
 *
 * Refusé en production et si les données de démo existent déjà. MySQL 8 / MariaDB uniquement.
 */
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'warn';
const env = require('../src/config/env');
const db = require('../src/models');
const caisseService = require('../src/services/caisse.service');
const commandes = require('../src/services/commande.service');
const paiements = require('../src/services/paiement.service');
const depenses = require('../src/services/depense.service');
const stock = require('../src/services/stock.service');

const JOURS = 30;
const MOT_DE_PASSE = 'Demo-2026!';
const DOMAINE = 'demo.bop.sn';

// ---------------------------------------------------------------- hasard reproductible
let graine = 20261121;
function hasard() {
  graine = (graine + 0x6d2b79f5) | 0;
  let t = graine;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const entre = (a, b) => a + Math.floor(hasard() * (b - a + 1));
const choisir = (liste) => liste[Math.floor(hasard() * liste.length)];
const chance = (p) => hasard() < p;
const arrondi500 = (n) => Math.max(500, Math.round(n / 500) * 500);
function pondere(paires) {
  const total = paires.reduce((s, [, p]) => s + p, 0);
  let r = hasard() * total;
  for (const [v, p] of paires) if ((r -= p) < 0) return v;
  return paires[0][0];
}

// ---------------------------------------------------------------- dates
const pad = (n) => String(n).padStart(2, '0');
const jourIso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const sql = (d) => `${jourIso(d)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
function jourDecale(n) {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + n);
  return d;
}

// ---------------------------------------------------------------- référentiel de démo
const PRENOMS = [
  'Aminata',
  'Cheikh',
  'Mariama',
  'Ousmane',
  'Fatou',
  'Ibrahima',
  'Ndeye',
  'Mamadou',
  'Aïssatou',
  'Abdoulaye',
  'Coumba',
  'Pape',
  'Astou',
  'Modou',
  'Rokhaya',
  'Serigne',
  'Bineta',
  'Alioune',
];
const NOMS = [
  'Diop',
  'Ndiaye',
  'Fall',
  'Sow',
  'Gueye',
  'Faye',
  'Sarr',
  'Ba',
  'Cissé',
  'Diallo',
  'Mbaye',
  'Seck',
  'Kane',
  'Thiam',
  'Diouf',
];
const STRUCTURES = [
  'Boutique Keur Fatou',
  'Association Jàmm',
  'École Les Pédagogues',
  'Restaurant Le Baobab',
  'Pharmacie Yoff',
  'Église Saint-Paul',
  'Dahira Moustarchidine',
  'Cabinet Diallo & Associés',
  'Salon Beauté Divine',
  'Agence Teranga Events',
  'Supermarché Bonne Affaire',
  'Lycée Blaise Diagne',
  'Tailleur Couture Chic',
  'ONG Jeunesse Avenir',
];
const telephone = () =>
  `${choisir(['77', '78', '76', '70'])}${entre(100, 999)}${pad(entre(0, 99))}${pad(entre(0, 99))}`;
const passage = () => `${choisir(PRENOMS)} ${choisir(NOMS)}`;

async function creerUtilisateur({ prenom, nom, role, siteId }) {
  return db.User.create({
    prenom,
    nom,
    email: `${prenom
      .toLowerCase()
      .normalize('NFD')
      .replace(/[^a-z]/g, '')}@${DOMAINE}`,
    telephone: telephone(),
    role,
    siteId,
    actif: true,
    mustChangePassword: false,
    passwordHash: await db.User.hashPassword(MOT_DE_PASSE),
  });
}

async function structure() {
  const sp = await db.Site.findOne({ order: [['id', 'ASC']] });
  const th = await db.Site.create({
    code: 'TH',
    nom: 'BOP Thiès',
    adresse: 'Avenue Lamine Guèye, Thiès',
    telephone: '33 951 00 00',
    piedFacture: 'Merci pour votre confiance · BOP Impression Thiès',
  });
  await db.Depot.create({ siteId: th.id, code: 'TH', nom: 'Dépôt Thiès', estPrincipal: true });
  const c2 = await db.Caisse.create({
    siteId: sp.id,
    code: 'C2',
    libelle: 'Caisse 2 · Atelier',
    plafondEspeces: 150000,
    seuilEcart: 1000,
  });
  const c3 = await db.Caisse.create({
    siteId: sp.id,
    code: 'C3',
    libelle: 'Caisse 3 · Grand format',
    plafondEspeces: 150000,
    seuilEcart: 1000,
  });
  const t1 = await db.Caisse.create({
    siteId: th.id,
    code: 'TH1',
    libelle: 'Caisse Thiès',
    plafondEspeces: 100000,
    seuilEcart: 1000,
  });

  const gora = await creerUtilisateur({ prenom: 'Gora', nom: 'Ndiaye', role: 'GERANT', siteId: sp.id });
  const khady = await creerUtilisateur({ prenom: 'Khady', nom: 'Fall', role: 'GERANT', siteId: th.id });
  const awa = await creerUtilisateur({ prenom: 'Awa', nom: 'Diop', role: 'CAISSIER', siteId: sp.id });
  const moussa = await creerUtilisateur({ prenom: 'Moussa', nom: 'Sarr', role: 'CAISSIER', siteId: sp.id });
  const fatou = await creerUtilisateur({ prenom: 'Fatou', nom: 'Ba', role: 'CAISSIER', siteId: th.id });
  await c2.addCaissier(awa);
  await c3.addCaissier(moussa);
  await t1.addCaissier(fatou);

  return {
    sites: { sp, th },
    gerants: { [sp.id]: gora, [th.id]: khady },
    equipes: [
      { user: awa, caisse: c2, rythme: [3, 6] },
      { user: moussa, caisse: c3, rythme: [2, 4] },
      { user: fatou, caisse: t1, rythme: [1, 4] },
    ],
    users: { gora, khady, awa, moussa, fatou },
  };
}

async function creerClients(equipe, n) {
  const clients = [];
  for (let i = 0; i < n; i++) {
    const revendeur = chance(0.3);
    clients.push(
      await db.Client.create({
        nom: chance(0.55)
          ? choisir(STRUCTURES) +
            (chance(0.3) ? ` ${choisir(['Médina', 'Parcelles', 'Pikine', 'Rufisque', 'Mbour'])}` : '')
          : passage(),
        telephone: telephone(),
        type: revendeur ? 'REVENDEUR' : 'PARTICULIER',
        ownerId: equipe.user.id,
        siteId: equipe.user.siteId,
        notes: revendeur ? 'Revendeur · paie souvent à la livraison' : null,
      }),
    );
  }
  return clients;
}

// ---------------------------------------------------------------- articles
async function catalogue() {
  const variantes = await db.Variante.findAll({
    where: { actif: true },
    include: [
      {
        model: db.Produit,
        as: 'produit',
        where: { actif: true },
        include: [{ model: db.OptionProduit, as: 'options', required: false }],
      },
    ],
  });
  return variantes;
}

function ligneAuHasard(variantes) {
  const v = choisir(variantes);
  const p = v.produit;
  const ligne = { varianteId: String(v.id), prixUnitaire: '' };
  if (p.modeTarif === 'M2') {
    ligne.largeur = String(choisir([1, 1.5, 2, 2.5, 3, 4]));
    ligne.hauteur = String(choisir([0.8, 1, 1.5, 2]));
    ligne.uniteMesure = 'm';
    ligne.quantite = String(entre(1, 3));
  } else if (p.modeTarif === 'LOT') {
    ligne.quantite = String(
      pondere([
        [1, 6],
        [2, 3],
        [5, 1],
      ]),
    );
  } else {
    ligne.quantite = String(
      pondere([
        [entre(1, 5), 4],
        [entre(10, 30), 3],
        [entre(40, 100), 1],
      ]),
    );
  }
  const options = (p.options || []).filter((o) => o.actif !== false);
  if (options.length && chance(0.3)) ligne.options = [String(choisir(options).id)];
  // Prix négocié de temps en temps (remise conservée)
  if (chance(0.12)) ligne.prixUnitaire = String(arrondi500((v.prixClient || 1000) * 0.9));
  return ligne;
}

// ---------------------------------------------------------------- une journée
async function journee({ jour, estAujourdhui, ctx, modes, variantes, categories }) {
  const ouvertes = [];
  for (const eq of ctx.equipes) {
    // Fatou ne travaille pas le dimanche
    if (eq.user.siteId === ctx.sites.th.id && jour.getUTCDay() === 0) continue;
    const fond = await caisseService.dernierFond(eq.caisse.id);
    const session = await caisseService.ouvrir(eq.user, eq.caisse.id, {
      saisie: 'global',
      fond: String(fond || 10000),
    });
    ouvertes.push({ eq, session });

    // 1. Suivi des commandes précédentes : prêtes, soldées, livrées
    const enCours = await db.Commande.findAll({
      where: { userId: eq.user.id, statut: ['EN_COURS', 'PRETE'] },
      order: [['id', 'ASC']],
    });
    for (const c of enCours) {
      if (c.statut === 'EN_COURS' && chance(0.55)) {
        await commandes.changerStatut(eq.user, c.id, 'PRETE');
        continue;
      }
      if (c.statut === 'PRETE' && chance(0.7)) {
        const reste = c.total - c.montantPaye;
        if (reste > 0 && chance(c.typeClient === 'REVENDEUR' ? 0.55 : 0.85)) {
          await paiements.encaisser(eq.user, c.id, {
            montant: String(reste),
            modePaiementId: String(choisir(modes.paiement)),
          });
        }
        await commandes.changerStatut(eq.user, c.id, 'LIVREE');
      }
    }
    // Quelques créances anciennes réglées en partie
    const livreesImpayees = await db.Commande.findAll({ where: { userId: eq.user.id, statut: 'LIVREE' } });
    for (const c of livreesImpayees.filter((x) => x.total > x.montantPaye)) {
      if (chance(0.15)) {
        const reste = c.total - c.montantPaye;
        await paiements.encaisser(eq.user, c.id, {
          montant: String(chance(0.5) ? reste : arrondi500(reste / 2)),
          modePaiementId: String(modes.wave),
        });
      }
    }

    // 2. Nouvelles commandes
    const nb = entre(...eq.rythme);
    for (let i = 0; i < nb; i++) {
      const lignes = {};
      const nbLignes = pondere([
        [1, 6],
        [2, 3],
        [3, 1],
      ]);
      for (let k = 0; k < nbLignes; k++) lignes[`l${k}`] = ligneAuHasard(variantes);
      const avecClient = chance(0.65);
      const body = {
        lignes,
        dateLivraison: jourIso(new Date(jour.getTime() + entre(1, 4) * 86400000)),
        notes: chance(0.25)
          ? choisir([
              'BAT validé par WhatsApp',
              'Logo fourni par le client',
              'Couleurs : bleu et or',
              'Urgent · client passe à 17h',
              'Fichier à refaire (mauvaise résolution)',
            ])
          : '',
      };
      if (avecClient) body.clientId = String(choisir(eq.clients).id);
      else
        Object.assign(body, {
          clientNom: passage(),
          clientTelephone: chance(0.7) ? telephone() : '',
          typeClient: 'PARTICULIER',
        });

      // Aperçu du total pour l'acompte
      const profil = pondere([
        ['comptant', 4],
        ['acompte', 4],
        ['rien', 2],
      ]);
      let commande;
      try {
        commande = await commandes.creer(eq.user, body);
      } catch (err) {
        if (err instanceof commandes.CommandeError) continue; // article indisponible : on passe
        throw err;
      }
      const montant =
        profil === 'comptant'
          ? commande.total
          : profil === 'acompte'
            ? Math.min(commande.total, arrondi500(commande.total * choisir([0.3, 0.5, 0.5, 0.6])))
            : 0;
      if (montant > 0) {
        const mode = pondere([
          [modes.especes, 5],
          [modes.wave, 3],
          [modes.om, 1.5],
          [modes.free, 0.5],
        ]);
        await paiements.encaisser(eq.user, commande.id, { montant: String(montant), modePaiementId: String(mode) });
      } else if (chance(0.12)) {
        await commandes.changerStatut(
          eq.user,
          commande.id,
          'ANNULEE',
          choisir(['Client injoignable', 'Doublon', 'Client a annulé']),
        );
      }
      if (profil === 'comptant' && !estAujourdhui && chance(0.5)) {
        await commandes.changerStatut(eq.user, commande.id, 'LIVREE'); // retrait immédiat au comptoir
      }
    }

    // 3. Petites dépenses de caisse
    if (chance(0.55)) {
      const cat = choisir(categories.caisse);
      await depenses.creer(
        eq.user,
        {
          libelle: choisir([
            'Transport livraison',
            'Crédit téléphone',
            'Encre et consommables',
            'Déjeuner équipe',
            'Papier A4 (rames)',
            'Taxi fournisseur',
          ]),
          montant: String(choisir([1000, 1500, 2000, 2500, 3000, 5000, 7500])),
          categorieId: String(cat.id),
          dateDepense: jourIso(jour),
          source: 'CAISSE',
          modePaiementId: String(modes.especes),
        },
        null,
      );
    }
  }

  // 4. Fin de journée : remise au coffre et clôture (sauf la journée en cours pour Awa et Fatou)
  for (const { eq, session } of ouvertes) {
    const resteOuverte = estAujourdhui && eq.user.id !== ctx.users.moussa.id;
    const etat = await caisseService.etat(await db.SessionCaisse.findByPk(session.id));
    if (etat.especesTheoriques > 90000 && !resteOuverte) {
      await caisseService.ajouterMouvement(eq.user, session.id, {
        type: 'RETRAIT',
        montant: String(arrondi500(etat.especesTheoriques - 30000)),
        motif: 'Remise au coffre',
      });
    }
    if (resteOuverte) continue;
    const theorique = (await caisseService.etat(await db.SessionCaisse.findByPk(session.id))).especesTheoriques;
    // La veille, Moussa clôture avec un manquant : une clôture reste « à valider » par le gérant
    const veilleMoussa = jour.getTime() === jourDecale(-1).getTime() && eq.user.id === ctx.users.moussa.id;
    const ecart = veilleMoussa
      ? -2500
      : pondere([
          [0, 85],
          [-500, 5],
          [500, 3],
          [-2500, 4],
          [-5000, 1],
          [3000, 2],
        ]);
    const reel = Math.max(0, theorique + ecart);
    const { horsSeuil } = await caisseService.cloturer(eq.user, session.id, {
      saisie: 'global',
      reel: String(reel),
      fondLaisse: String(Math.min(reel, 10000)),
      justification:
        Math.abs(reel - theorique) > 1000
          ? choisir([
              'Monnaie rendue en trop',
              'Erreur de rendu sur une commande',
              'Billet de 5 000 non retrouvé',
              'Encaissement Wave saisi en espèces',
            ])
          : '',
    });
    if (horsSeuil && jour < jourDecale(-2)) await caisseService.valider(ctx.gerants[eq.user.siteId], session.id);
  }
}

// ---------------------------------------------------------------- datation
const TABLES = [
  'Client',
  'Commande',
  'CommandeLigne',
  'CommandeEvenement',
  'CommandePaiement',
  'Mouvement',
  'MouvementStock',
  'Document',
  'Depense',
  'Notification',
  'SessionCaisse',
];

async function reperes() {
  const r = {};
  for (const m of TABLES) r[m] = (await db[m].max('id')) || 0;
  return r;
}

/** Date les lignes créées depuis `avant` dans la plage [debut, fin] (ordre des id conservé). */
async function dater(avant, debut, fin) {
  const q = db.sequelize.getQueryInterface().quoteIdentifier.bind(db.sequelize.getQueryInterface());
  for (const m of TABLES) {
    const table = q(db[m].getTableName());
    const max = (await db[m].max('id')) || 0;
    const n = max - avant[m];
    if (n <= 0) continue;
    const pas = Math.max(1, Math.floor((fin - debut) / 1000 / (n + 1)));
    const premier = avant[m] + 1;
    const base = sql(debut);
    if (m === 'SessionCaisse') {
      // Ouverture 15 min avant la première opération, sans déborder sur la veille
      const minuit = new Date(debut);
      minuit.setUTCHours(0, 0, 0, 0);
      const ouverture = new Date(Math.max(minuit.getTime(), debut.getTime() - 15 * 60000));
      await db.sequelize.query(
        `UPDATE ${table} SET ouvert_le = ?, cloture_le = IF(cloture_le IS NULL, NULL, ?), valide_le = IF(valide_le IS NULL, NULL, DATE_ADD(?, INTERVAL 10 MINUTE)), created_at = ?, updated_at = ? WHERE id > ?`,
        {
          replacements: [
            sql(ouverture),
            sql(new Date(fin.getTime() + 20 * 60000)),
            sql(new Date(fin.getTime() + 20 * 60000)),
            sql(ouverture),
            sql(fin),
            avant[m],
          ],
        },
      );
      continue;
    }
    await db.sequelize.query(
      `UPDATE ${table} SET created_at = DATE_ADD(?, INTERVAL ((id - ?) * ?) SECOND)${db[m].rawAttributes.updatedAt ? ', updated_at = created_at' : ''} WHERE id > ?`,
      { replacements: [base, premier, pas, avant[m]] },
    );
  }
}

// ---------------------------------------------------------------- programme
async function main() {
  if (env.nodeEnv === 'production') throw new Error('Données de démo interdites en production.');
  if (!['mysql', 'mariadb'].includes(db.sequelize.getDialect())) throw new Error('Script prévu pour MySQL / MariaDB.');
  if (await db.User.findOne({ where: { email: `awa@${DOMAINE}` } })) {
    throw new Error(`Les données de démo existent déjà (awa@${DOMAINE}).`);
  }
  const t0 = Date.now();
  const ctx = await structure();
  for (const eq of ctx.equipes) eq.clients = await creerClients(eq, eq.user.id === ctx.users.awa.id ? 14 : 9);

  const code = async (c) => (await db.ModePaiement.findOne({ where: { code: c } })).id;
  const modes = {
    especes: await code('ESPECES'),
    wave: await code('WAVE'),
    om: await code('OM'),
    free: await code('FREE'),
    virement: await code('VIREMENT'),
  };
  modes.paiement = [modes.especes, modes.especes, modes.wave, modes.om];
  const toutes = await db.CategorieDepense.findAll({ where: { actif: true } });
  const parNom = (re) => toutes.find((c) => re.test(c.nom)) || choisir(toutes);
  const categories = {
    caisse: toutes.filter((c) => /transport|fourniture|consommable|divers|restaur|téléphone|telecom/i.test(c.nom)),
    loyer: parNom(/loyer/i),
    energie: parNom(/électricité|electricite|eau|énergie/i),
    salaire: parNom(/salaire|personnel/i),
    achat: parNom(/achat|matière|matiere|fourniture/i),
  };
  if (!categories.caisse.length) categories.caisse = toutes;
  const variantes = await catalogue();
  const stockees = await stock.variantesStockees();

  for (let d = -(JOURS - 1); d <= 0; d++) {
    const jour = jourDecale(d);
    const estAujourdhui = d === 0;
    const avant = await reperes();

    // Approvisionnement : stock initial puis réassort à mi-mois
    if (d === -(JOURS - 1) || d === -14) {
      for (const site of [ctx.sites.sp, ctx.sites.th]) {
        const depot = await db.Depot.findOne({ where: { siteId: site.id, estPrincipal: true } });
        const lignes = {};
        stockees.forEach((v, k) => {
          lignes[`v${k}`] = {
            varianteId: String(v.id),
            quantite: String(site.id === ctx.sites.sp.id ? entre(150, 400) : entre(40, 120)),
            coutUnitaire: String(v.coutRevient || Math.round((v.prixClient || 1000) * 0.45)),
          };
        });
        await stock.entreeOuSortie(ctx.gerants[site.id], 1, {
          depotId: String(depot.id),
          lignes,
          motif: d === -14 ? 'Réassort fournisseur' : 'Stock initial',
          reference: `BL-${jourIso(jour).replace(/-/g, '')}`,
        });
      }
    }
    // Charges du mois (hors caisse)
    if (d === -(JOURS - 1) || d === -20) {
      for (const site of [ctx.sites.sp, ctx.sites.th]) {
        const g = ctx.gerants[site.id];
        const grand = site.id === ctx.sites.sp.id;
        const charges =
          d === -(JOURS - 1)
            ? [
                [categories.loyer, 'Loyer du local', grand ? 250000 : 120000],
                [categories.salaire, 'Salaires du personnel', grand ? 450000 : 180000],
              ]
            : [
                [categories.energie, 'Facture Senelec', grand ? 68000 : 31000],
                [categories.achat, 'Achat encre et papier', grand ? 145000 : 52000],
              ];
        for (const [cat, libelle, montant] of charges) {
          await depenses.creer(
            g,
            {
              libelle,
              montant: String(montant),
              categorieId: String(cat.id),
              dateDepense: jourIso(jour),
              source: 'HORS_CAISSE',
              modePaiementId: String(modes.virement),
              fournisseur: libelle.includes('Senelec') ? 'Senelec' : null,
            },
            null,
          );
        }
      }
    }

    await journee({ jour, estAujourdhui, ctx, modes, variantes, categories });

    // Datation de la journée
    let debut = new Date(jour.getTime() + 8 * 3600000 + 15 * 60000);
    let fin = new Date(jour.getTime() + 18 * 3600000 + 30 * 60000);
    if (estAujourdhui) {
      fin = new Date(Date.now() - 2 * 60000);
      debut = new Date(Math.max(jour.getTime() + 60000, fin.getTime() - 9 * 3600000));
    }
    await dater(avant, debut, fin);
    process.stdout.write(`\r  ${jourIso(jour)} · ${await db.Commande.count()} commandes`);
  }

  // Notifications anciennes : lues
  await db.sequelize.query(`UPDATE notifications SET lu_le = created_at WHERE lu_le IS NULL AND created_at < ?`, {
    replacements: [sql(jourDecale(-2))],
  });
  // Seuils d'alerte : quelques articles en stock bas pour la démo
  const sp = await db.Depot.findOne({ where: { siteId: ctx.sites.sp.id, estPrincipal: true } });
  for (const v of stockees.slice(0, 2)) {
    const niveau = await db.StockNiveau.findOne({ where: { depotId: sp.id, varianteId: v.id } });
    if (niveau) await stock.definirSeuil(ctx.users.gora, sp.id, v.id, String(niveau.quantite + 20));
  }

  const n = {
    commandes: await db.Commande.count(),
    paiements: await db.CommandePaiement.count(),
    depenses: await db.Depense.count(),
    documents: await db.Document.count(),
    sessions: await db.SessionCaisse.count(),
  };
  console.log(`\n\nDonnées de démo créées en ${Math.round((Date.now() - t0) / 1000)} s :`, n);
  console.log(`\nComptes de démo (mot de passe : ${MOT_DE_PASSE})`);
  console.log(`  Gérant Dakar     gora@${DOMAINE}`);
  console.log(`  Gérante Thiès    khady@${DOMAINE}`);
  console.log(`  Caissière        awa@${DOMAINE}     (Caisse 2 · Atelier, ouverte)`);
  console.log(`  Caissier         moussa@${DOMAINE}  (Caisse 3 · Grand format)`);
  console.log(`  Caissière Thiès  fatou@${DOMAINE}   (Caisse Thiès, ouverte)`);
}

main()
  .then(() => db.sequelize.close())
  .catch(async (err) => {
    console.error('\nÉchec :', err.errors || err.message);
    if (process.env.DEBUG) console.error(err);
    await db.sequelize.close();
    process.exit(1);
  });
