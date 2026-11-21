/**
 * Bilans de gestion (semaine, mois, année) pour le gérant et l'administrateur.
 *
 * Recettes = argent encaissé dans les caisses (encaissements − remboursements, par date d'encaissement).
 * Salaires = dépenses de la catégorie SALAIRES ; dépenses + charges = toutes les autres dépenses actives.
 * Bénéfice net = recettes − (salaires + dépenses et charges) ; marge = bénéfice / recettes.
 * Stock utilisé = sorties de stock à la livraison des commandes, valorisées au coût de revient
 * (à défaut, dernier coût d'achat) : information de suivi, non ajoutée aux charges (les achats sont déjà des dépenses).
 */
const { Op } = require('sequelize');

const db = () => require('../models');
const JOUR = 86400000;
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const VUES = { semaine: 'Bilan de la semaine', mois: 'Bilan du mois', annee: "Bilan de l'année" };

function dateValide(s) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !Number.isNaN(Date.parse(s)) ? s : iso(Date.now());
}

/** Période du bilan : bornes, granularité, libellé, périodes voisines. */
function lirePeriode(q = {}) {
  const vue = VUES[q.bilan] ? q.bilan : 'mois';
  const d = new Date(`${dateValide(q.date)}T00:00:00Z`);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  let du;
  let au;
  let precedent;
  let suivant;
  let libelle;
  if (vue === 'semaine') {
    const lundi = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * JOUR);
    du = iso(lundi);
    au = iso(lundi.getTime() + 6 * JOUR);
    precedent = iso(lundi.getTime() - 7 * JOUR);
    suivant = iso(lundi.getTime() + 7 * JOUR);
    const f = (s) =>
      new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
        new Date(`${s}T00:00:00Z`),
      );
    libelle = `Semaine du ${f(du)} au ${f(au)} ${new Date(`${au}T00:00:00Z`).getUTCFullYear()}`;
  } else if (vue === 'mois') {
    du = iso(Date.UTC(y, m, 1));
    au = iso(Date.UTC(y, m + 1, 0));
    precedent = iso(Date.UTC(y, m - 1, 1));
    suivant = iso(Date.UTC(y, m + 1, 1));
    libelle = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
    libelle = libelle.charAt(0).toUpperCase() + libelle.slice(1);
  } else {
    du = `${y}-01-01`;
    au = `${y}-12-31`;
    precedent = `${y - 1}-01-01`;
    suivant = `${y + 1}-01-01`;
    libelle = `Année ${y}`;
  }
  return {
    vue,
    titre: VUES[vue],
    du,
    au,
    libelle,
    precedent,
    suivant,
    estCourante: du <= iso(Date.now()) && iso(Date.now()) <= au,
    granularite: vue === 'annee' ? 'mois' : 'jour',
  };
}

/** Colonnes du détail : jours (semaine, mois) ou mois (année). */
function colonnes(p) {
  if (p.granularite === 'mois') {
    const y = Number(p.du.slice(0, 4));
    return MOIS.map((nom, i) => ({
      cle: `${y}-${String(i + 1).padStart(2, '0')}`,
      label: new Intl.DateTimeFormat('fr-FR', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, i, 1))),
      labelCourt: nom,
    }));
  }
  const out = [];
  for (let t = new Date(`${p.du}T00:00:00Z`).getTime(); t <= new Date(`${p.au}T00:00:00Z`).getTime(); t += JOUR) {
    const d = new Date(t);
    out.push({
      cle: iso(t),
      label: new Intl.DateTimeFormat('fr-FR', {
        weekday: 'long',
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      }).format(d),
      labelCourt:
        p.vue === 'semaine'
          ? new Intl.DateTimeFormat('fr-FR', { weekday: 'short', timeZone: 'UTC' }).format(d)
          : String(d.getUTCDate()),
    });
  }
  return out;
}

const vide = () => ({ recettes: 0, salaires: 0, depenses: 0 });
function completer(x) {
  const totalCharges = x.salaires + x.depenses;
  const benefice = x.recettes - totalCharges;
  return { ...x, totalCharges, benefice, marge: x.recettes ? Math.round((benefice / x.recettes) * 1000) / 10 : null };
}

/** Calcule le bilan d'une période pour un site (null = tous les sites). */
async function calculer(siteId, p) {
  const { Mouvement, SessionCaisse, Depense, CategorieDepense, Caisse, Site, Commande, MouvementStock, Variante } =
    db();
  const debut = new Date(`${p.du}T00:00:00Z`);
  const fin = new Date(new Date(`${p.au}T00:00:00Z`).getTime() + JOUR);
  const plage = { [Op.gte]: debut, [Op.lt]: fin };
  const site = siteId ? { siteId } : {};
  const cle = (date) => (p.granularite === 'mois' ? iso(date).slice(0, 7) : iso(date));

  const [mouvements, depenses, caisses, commandes, sorties] = await Promise.all([
    Mouvement.findAll({
      where: { type: ['ENCAISSEMENT', 'REMBOURSEMENT'], annule: false, createdAt: plage },
      include: [{ model: SessionCaisse, as: 'session', where: site, attributes: ['caisseId'] }],
      attributes: ['sens', 'montant', 'createdAt'],
    }),
    Depense.findAll({
      where: { ...site, statut: 'ACTIVE', dateDepense: { [Op.gte]: p.du, [Op.lte]: p.au } },
      include: [{ model: CategorieDepense, as: 'categorie', attributes: ['code', 'nom'] }],
      attributes: ['montant', 'dateDepense', 'caisseId', 'categorieId'],
    }),
    Caisse.findAll({
      where: site,
      include: [{ model: Site, as: 'site', attributes: ['nom'] }],
      order: [['code', 'ASC']],
    }),
    Commande.findAll({
      where: { ...site, statut: { [Op.ne]: 'ANNULEE' }, createdAt: plage },
      attributes: ['caisseId', 'total'],
    }),
    MouvementStock.findAll({
      where: { type: ['VENTE', 'RETOUR_VENTE'], createdAt: plage },
      attributes: ['varianteId', 'quantite', 'reference'],
    }),
  ]);

  // Stock utilisé par caisse : la référence du mouvement est le numéro de commande
  const numeros = [...new Set(sorties.map((s) => s.reference).filter(Boolean))];
  const cmdParNumero = new Map(
    numeros.length
      ? (await Commande.findAll({ where: { numero: numeros, ...site }, attributes: ['numero', 'caisseId'] })).map(
          (c) => [c.numero, c],
        )
      : [],
  );
  const varIds = [...new Set(sorties.map((s) => s.varianteId))];
  const couts = new Map();
  if (varIds.length) {
    for (const v of await Variante.findAll({ where: { id: varIds }, attributes: ['id', 'coutRevient'] })) {
      if (v.coutRevient) couts.set(v.id, v.coutRevient);
    }
    const achats = await MouvementStock.findAll({
      where: { varianteId: varIds, type: 'ENTREE', coutUnitaire: { [Op.ne]: null } },
      attributes: ['varianteId', 'coutUnitaire'],
      order: [['id', 'ASC']],
    });
    const dernier = new Map(achats.map((a) => [a.varianteId, a.coutUnitaire]));
    for (const id of varIds) if (!couts.has(id) && dernier.has(id)) couts.set(id, dernier.get(id));
  }

  // Agrégation
  const cols = colonnes(p);
  const parPeriode = new Map(cols.map((c) => [c.cle, { ...c, ...vide() }]));
  const parCaisse = new Map(
    caisses.map((c) => [
      c.id,
      {
        id: c.id,
        libelle: c.libelle,
        code: c.code,
        site: c.site ? c.site.nom : '',
        recettes: 0,
        depenses: 0,
        commandes: 0,
        ventes: 0,
        stockQte: 0,
        stockValeur: 0,
      },
    ]),
  );
  const horsCaisse = { salaires: 0, depenses: 0, parCategorie: new Map() };
  const total = vide();

  for (const m of mouvements) {
    const v = m.sens * m.montant;
    total.recettes += v;
    const b = parPeriode.get(cle(m.createdAt));
    if (b) b.recettes += v;
    const c = parCaisse.get(m.session.caisseId);
    if (c) c.recettes += v;
  }
  for (const d of depenses) {
    const salaire = d.categorie && d.categorie.code === 'SALAIRES';
    total[salaire ? 'salaires' : 'depenses'] += d.montant;
    const b = parPeriode.get(cle(`${d.dateDepense}T00:00:00Z`));
    if (b) b[salaire ? 'salaires' : 'depenses'] += d.montant;
    const c = d.caisseId && parCaisse.get(d.caisseId);
    if (c) c.depenses += d.montant;
    else {
      horsCaisse[salaire ? 'salaires' : 'depenses'] += d.montant;
      const nom = d.categorie ? d.categorie.nom : 'Autres';
      horsCaisse.parCategorie.set(nom, (horsCaisse.parCategorie.get(nom) || 0) + d.montant);
    }
  }
  for (const cmd of commandes) {
    const c = cmd.caisseId && parCaisse.get(cmd.caisseId);
    if (c) {
      c.commandes += 1;
      c.ventes += cmd.total;
    }
  }
  let stockTotal = { qte: 0, valeur: 0 };
  for (const s of sorties) {
    const cmd = cmdParNumero.get(s.reference);
    if (!cmd) continue; // autre site ou sortie manuelle
    const qte = -s.quantite; // VENTE négative, RETOUR_VENTE positive
    const valeur = qte * (couts.get(s.varianteId) || 0);
    stockTotal = { qte: stockTotal.qte + qte, valeur: stockTotal.valeur + valeur };
    const c = cmd.caisseId && parCaisse.get(cmd.caisseId);
    if (c) {
      c.stockQte += qte;
      c.stockValeur += valeur;
    }
  }

  return {
    total: completer(total),
    lignes: [...parPeriode.values()].map(completer),
    caisses: [...parCaisse.values()]
      .map((c) => ({ ...c, net: c.recettes - c.depenses }))
      .sort((a, b) => b.recettes - a.recettes),
    horsCaisse: {
      salaires: horsCaisse.salaires,
      depenses: horsCaisse.depenses,
      total: horsCaisse.salaires + horsCaisse.depenses,
      parCategorie: [...horsCaisse.parCategorie.entries()]
        .map(([nom, montant]) => ({ nom, montant }))
        .sort((a, b) => b.montant - a.montant),
    },
    stock: stockTotal,
    commandes: { nombre: commandes.length, ventes: commandes.reduce((s, c) => s + c.total, 0) },
  };
}

/** Bilan + comparaison avec la période précédente. */
async function bilan(siteId, q) {
  const p = lirePeriode(q);
  const pPrec = lirePeriode({ bilan: p.vue, date: p.precedent });
  const [actuel, precedent] = await Promise.all([calculer(siteId, p), calculer(siteId, pPrec)]);
  const variation = (a, b) => (b ? Math.round(((a - b) / Math.abs(b)) * 100) : null);
  return {
    periode: p,
    ...actuel,
    precedent: precedent.total,
    variations: {
      recettes: variation(actuel.total.recettes, precedent.total.recettes),
      totalCharges: variation(actuel.total.totalCharges, precedent.total.totalCharges),
      benefice: variation(actuel.total.benefice, precedent.total.benefice),
    },
  };
}

module.exports = { VUES, lirePeriode, colonnes, calculer, bilan };
