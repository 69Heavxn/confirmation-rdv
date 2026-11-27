// Le mail de confirmation, mot pour mot comme le modèle.

// police des mails Outlook de l'équipe
export const FONT = 'font-family:Aptos,sans-serif;font-size:11pt';

// heures proposées : de 9:00 à 17:30, à l'heure ou à la demie
export const HEURES = [];
for (let m = 9 * 60; m <= 17 * 60 + 30; m += 30) {
  HEURES.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
}

const NBSP = ' '; // espace insécable, comme Outlook en français avant « : » et « ? »
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

// "2026-12-16" -> "mercredi 16 décembre 2026" ("1er" pour le premier du mois)
export function dateFr(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return '';
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return '';
  return `${JOURS[dt.getUTCDay()]} ${d === 1 ? '1er' : d} ${MOIS[mo - 1]} ${y}`;
}
// "10:00" -> "10 :00", comme dans le modèle
export const heureFr = (hhmm) => String(hhmm || '').replace(':', NBSP + ':');

export const nomMaj = (nom) => String(nom || '').replace(/\s+/g, ' ').trim().toLocaleUpperCase('fr-FR');

// Lignes du mail. Une ligne = liste de morceaux : texte, ou { href, text } pour un lien.
// Ligne vide = []. `trou` remplace ce qui manque (pour l'aperçu).
// mode 'visio' (lien Teams) ou 'physique' (RDV dans nos bureaux, à l'adresse donnée).
export function mailLines({ mode, civilite, nom, consultant, date, heure, teams, adresse }, trou = (q) => `[${q}]`) {
  const c = consultant || {};
  const f = !!c.feminin;
  const physique = mode === 'physique';
  const email = c.email || trou('e-mail du consultant');
  const jourJ = physique
    ? [['2. RENDEZ-VOUS LE JOUR J'], [`Au ${adresse || trou('adresse du bureau')}`]]
    : [['2. CONNEXION LE JOUR J'],
      [teams ? { href: teams, text: "Veuillez cliquer ici pour rejoindre l'échange." } : `Veuillez cliquer ici pour rejoindre l'échange. ${trou('lien Teams')}`]];
  return [
    [`${civilite === 'Madame' ? 'Chère' : civilite === 'Monsieur' ? 'Cher' : 'Cher/Chère'} ${civilite || trou('civilité')} ${nomMaj(nom) || trou('nom')},`],
    [],
    [`Je vous confirme votre rendez-vous ${physique ? 'dans nos bureaux' : 'en visioconférence'} le ${dateFr(date) || trou('date')} à ${heureFr(heure) || trou('heure')}, avec ${f ? 'notre consultante' : 'notre consultant'}, ${c.nom || trou('consultant')}.`],
    [],
    [`1. ÉTAPE PRÉALABLE${NBSP}: Transmission de votre relevé de carrière`],
    [`Pour permettre une analyse exhaustive de votre situation, merci de transmettre votre relevé de carrière à jour avant le rendez-vous directement à${NBSP}: `,
      c.email ? { href: 'mailto:' + c.email, text: c.email } : email, '.'],
    [],
    [`Besoin d'aide${NBSP}? Vous trouverez en pièces jointes les guides pour télécharger ce document sur Info-Retraite ou l’Assurance Retraite.`],
    [],
    ...jourJ,
    [`Contact direct ${f ? 'de la consultante' : 'du consultant'}${NBSP}: ${c.tel || trou('téléphone')}.`],
    [],
    ['Je reste à votre disposition pour toute précision.'],
    [],
    ['Bien cordialement,'],
  ];
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// pour Outlook : un paragraphe par ligne, sans marge, comme ce qu'Outlook écrit lui-même
export function toHtml(lines) {
  const p = (inner) => `<p class="MsoNormal" style="margin:0;${FONT}">${inner}</p>`;
  const body = lines.map((parts) => p(parts.length
    ? parts.map((x) => (typeof x === 'string' ? esc(x) : `<a href="${esc(x.href)}">${esc(x.text)}</a>`)).join('')
    : '&nbsp;')).join('');
  return `<div style="${FONT}">${body}</div>`;
}

// texte brut (si l'endroit où on colle ne prend pas la mise en forme)
export function toText(lines) {
  return lines.map((parts) => parts.map((x) => {
    if (typeof x === 'string') return x;
    return x.href.startsWith('mailto:') ? x.text : `${x.text} ${x.href}`;
  }).join('')).join('\r\n');
}

// --- lien Teams collé ---

// les liens « Safe Links » d'Outlook cachent le vrai lien dans ?url=
function sansSafeLinks(u) {
  try {
    const url = new URL(u);
    if (/\.safelinks\.protection\.outlook\.com$/i.test(url.hostname) && url.searchParams.get('url')) {
      return url.searchParams.get('url');
    }
  } catch { /* pas une adresse */ }
  return u;
}

const RE_URL = /https:\/\/[^\s"'<>]+/gi;
const estTeams = (u) => /^https:\/\/teams\.(microsoft|live)\.com\//i.test(u);
const estReunion = (u) => estTeams(u) && /\/(l\/meetup-join|meet)\//i.test(u);

// Ce qu'on a collé (lien seul, ou bloc Teams copié depuis Outlook) -> le lien pour rejoindre
export function lienTeams(html, text) {
  const hrefs = [...String(html || '').matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1].replace(/&amp;/g, '&'));
  const urls = [...hrefs, ...(String(text || '').match(RE_URL) || [])]
    .map((u) => sansSafeLinks(u.trim()).replace(/[.,;)]+$/, ''));
  return urls.find(estReunion) || urls.find(estTeams) || urls.find((u) => /^https:\/\//i.test(u)) || '';
}
export const lienValide = (u) => /^https:\/\/[^\s"'<>]+$/i.test(String(u || ''));
export { estTeams };
