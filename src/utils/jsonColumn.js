/** Convertit une valeur JSON lue en base (objet, chaîne ou null). */
function lireJson(valeur) {
  if (typeof valeur !== 'string') return valeur;
  try {
    return JSON.parse(valeur);
  } catch {
    return valeur;
  }
}

/**
 * Compatibilité MariaDB : JSON y est un LONGTEXT, donc mysql2 renvoie une chaîne.
 * Ajoute à chaque attribut JSON des modèles un accesseur qui la reconvertit (sans effet sur MySQL 8 / SQLite).
 */
function compatibiliteJson(models) {
  for (const model of Object.values(models)) {
    if (!model || !model.rawAttributes) continue;
    for (const [nom, attribut] of Object.entries(model.rawAttributes)) {
      if (attribut.type && attribut.type.key === 'JSON' && !attribut.get) {
        attribut.get = function get() {
          return lireJson(this.getDataValue(nom));
        };
      }
    }
    model.refreshAttributes();
  }
}

module.exports = { lireJson, compatibiliteJson };
