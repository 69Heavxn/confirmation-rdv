// Civilité et nom du client, à partir de ce qu'affiche la fiche Salesforce.

const CIV = [
  [/^(madame|mme\.?|mademoiselle|mlle\.?|mrs\.?|ms\.?)(\s+|$)/i, 'Madame'],
  [/^(monsieur|m\.|mr\.?)(\s+|$)/i, 'Monsieur'],
];
// "Mme Jeanne DUPONT" -> { civilite: 'Madame', nom: 'Jeanne DUPONT' }
export function parseName(raw) {
  const nom = String(raw || '').replace(/\s+/g, ' ').trim();
  for (const [re, civilite] of CIV) {
    if (re.test(nom)) return { civilite, nom: nom.replace(re, '').trim() };
  }
  return { civilite: '', nom };
}
// valeur d'un champ "Civilité" -> 'Madame' | 'Monsieur' | ''
export const civiliteOf = (raw) => parseName(String(raw || '') + ' x').civilite;

// au moins 2 lettres, toutes en majuscules (« M. » ou « J. » ne comptent pas)
const enMajuscules = (w) => (w.match(/\p{L}/gu) || []).length >= 2 && w === w.toLocaleUpperCase('fr-FR');

// nom de famille dans un nom complet :
// "Jeanne DUPONT" -> "DUPONT", "Jean-Pierre DE LA TOUR" -> "DE LA TOUR",
// "DUPONT Jeanne" -> "DUPONT", "Jeanne Dupont" -> "Dupont" (le dernier mot)
export function nomDeFamille(full) {
  const mots = String(full || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (mots.length <= 1) return mots.join('');
  let fin = mots.length;
  while (fin > 0 && enMajuscules(mots[fin - 1])) fin--;
  if (fin > 0 && fin < mots.length) return mots.slice(fin).join(' ');
  let debut = 0;
  while (debut < mots.length && enMajuscules(mots[debut])) debut++;
  if (debut > 0 && debut < mots.length) return mots.slice(0, debut).join(' ');
  return mots[mots.length - 1];
}
