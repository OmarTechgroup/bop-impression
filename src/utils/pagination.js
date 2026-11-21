/** Pagination des listes : 25 lignes par page, numéro lu dans `?page=`. */
const TAILLE = 25;

function lirePage(query, taille = TAILLE) {
  const page = Math.max(1, Math.min(100000, Number.parseInt(query && query.page, 10) || 1));
  return { page, limit: taille, offset: (page - 1) * taille };
}

/**
 * Exécute une requête paginée ; si la page demandée dépasse la dernière, renvoie la dernière.
 * @param {(opts: {limit:number, offset:number}) => Promise<{rows: any[], count: number}>} requete
 */
async function paginer(query, requete, taille = TAILLE) {
  let { page, limit, offset } = lirePage(query, taille);
  let { rows, count } = await requete({ limit, offset });
  const pages = Math.max(1, Math.ceil(count / taille));
  if (page > pages) {
    page = pages;
    offset = (page - 1) * taille;
    ({ rows, count } = await requete({ limit, offset }));
  }
  return {
    rows,
    pagination: {
      page,
      pages,
      total: count,
      taille,
      debut: count ? offset + 1 : 0,
      fin: Math.min(offset + taille, count),
    },
  };
}

module.exports = { TAILLE, lirePage, paginer };
