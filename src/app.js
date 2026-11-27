// Page d'installation du favori « Confirmation RDV » : on règle l'objet du mail
// et les consultants, puis on glisse le favori dans la barre de favoris.
// Les réglages restent dans ce navigateur et sont mis dans le favori lui-même.
import { h, copyText } from './dom.js';
import { lueur } from './lueur.js';

/* global __VERSION__, __FAVORI__ */
const KEY = 'confirmation.cfg';
const app = document.getElementById('app');
const vide = () => ({ nom: '', email: '', tel: '', feminin: false, adresse: '' });
const str = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);

function nettoyer(c) {
  const list = Array.isArray(c && c.consultants) ? c.consultants.slice(0, 20) : [];
  return {
    objet: str(c && c.objet, 200),
    consultants: list.map((x) => ({
      nom: str(x.nom, 80), email: str(x.email, 120), tel: str(x.tel, 30), feminin: !!x.feminin, adresse: str(x.adresse, 160),
    })),
  };
}

function charger() {
  // lien d'installation « …#config=… » : la partie après # ne part jamais sur Internet
  const m = /[#&]config=([A-Za-z0-9_-]+)/.exec(location.hash);
  if (m) {
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
      const json = new TextDecoder().decode(Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)));
      const cfg = nettoyer(JSON.parse(json));
      sauver(cfg);
      return cfg;
    } catch { /* lien abîmé : on prend ce qui est déjà enregistré */ }
  }
  try {
    const cfg = nettoyer(JSON.parse(localStorage.getItem(KEY) || '{}'));
    if (!cfg.consultants.length) cfg.consultants.push(vide());
    return cfg;
  } catch {
    return { objet: '', consultants: [vide()] };
  }
}
function sauver(cfg) {
  try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* navigation privée */ }
}

const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
function probleme(cfg) {
  if (!cfg.objet) return 'Indique l\'objet du mail.';
  if (!cfg.consultants.length) return 'Ajoute au moins un consultant.';
  for (const [i, c] of cfg.consultants.entries()) {
    const n = `Consultant ${i + 1}`;
    if (!c.nom) return `${n} : indique le prénom et le NOM.`;
    if (!emailOk(c.email)) return `${c.nom} : l'e-mail n'est pas valide.`;
    if (!c.tel) return `${c.nom} : indique le téléphone.`;
  }
  return '';
}

// le code du favori, avec les réglages dedans
function favoriHref(cfg) {
  const conf = encodeURIComponent(JSON.stringify(cfg)).replace(/'/g, '%27');
  const code = __FAVORI__.replace('__CONFIG__', conf);
  // une adresse javascript: est décodée (%XX) avant d'être exécutée
  return 'javascript:' + code.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A').replace(/\t/g, '%09').replace(/#/g, '%23');
}

let cfg = charger();

function render() {
  const favori = h('a', { class: 'btn primary bm', title: 'Glisse-moi dans la barre de favoris' }, 'Confirmation RDV');
  const favoriErr = h('p', { class: 'err' });
  const copie = h('button', { class: 'btn', type: 'button' }, 'Copier le code du favori');
  const copieMsg = h('span', { class: 'muted' });
  copie.addEventListener('click', async () => {
    copieMsg.textContent = (await copyText(favori.href)) ? 'Code copié.' : 'Copie impossible.';
  });

  function maj() {
    sauver(cfg);
    const p = probleme(cfg);
    favoriErr.textContent = p;
    favori.hidden = !!p;
    copie.disabled = !!p;
    if (!p) favori.href = favoriHref(cfg);
  }

  const objet = h('input', { type: 'text', value: cfg.objet, placeholder: 'Ex. : Confirmation de RDV - Société', 'aria-label': 'Objet du mail' });
  objet.addEventListener('input', () => { cfg.objet = str(objet.value, 200); maj(); });

  const lignes = cfg.consultants.map((c, i) => {
    const champ = (k, attrs) => {
      const el = h('input', { ...attrs, value: c[k] });
      el.addEventListener('input', () => { c[k] = str(el.value, attrs.maxlength); maj(); });
      return el;
    };
    const genre = h('select', { 'aria-label': 'Consultant ou consultante' },
      h('option', { value: '' }, 'consultant'), h('option', { value: 'f' }, 'consultante'));
    genre.value = c.feminin ? 'f' : '';
    genre.addEventListener('change', () => { c.feminin = genre.value === 'f'; maj(); });
    return h('div', { class: 'cons' },
      champ('nom', { type: 'text', placeholder: 'Prénom NOM', 'aria-label': 'Prénom et NOM', maxlength: 80 }),
      champ('email', { type: 'email', placeholder: 'e-mail', 'aria-label': 'E-mail', maxlength: 120 }),
      champ('tel', { type: 'tel', placeholder: 'téléphone', 'aria-label': 'Téléphone', maxlength: 30 }),
      genre,
      h('button', {
        class: 'icon', type: 'button', title: 'Supprimer', 'aria-label': `Supprimer ${c.nom || 'ce consultant'}`,
        onclick: () => { cfg.consultants.splice(i, 1); sauver(cfg); render(); },
      }, '×'),
      champ('adresse', { type: 'text', class: 'adr', placeholder: 'adresse du bureau (RDV physique)', 'aria-label': 'Adresse du bureau', maxlength: 160 }));
  });

  app.replaceChildren(
    h('section', { class: 'tile glow' },
      h('h2', {}, 'Réglages'),
      h('p', { class: 'sub' }, 'Ils restent dans ce navigateur et sont copiés dans le favori.'),
      h('label', { class: 'field' }, 'Objet du mail', objet),
      h('div', { class: 'field' }, 'Consultants'),
      h('div', { class: 'conss' }, lignes),
      h('div', { class: 'row' },
        h('button', { class: 'btn', type: 'button', onclick: () => { cfg.consultants.push(vide()); sauver(cfg); render(); } }, '+ Ajouter un consultant'))),
    h('section', { class: 'tile glow' },
      h('h2', {}, 'Installer le favori'),
      h('p', { class: 'sub' }, 'Affiche la barre de favoris (Ctrl+Maj+B), puis fais glisser ce bouton dedans.'),
      h('div', { class: 'row center' }, favori),
      favoriErr,
      h('p', { class: 'muted' }, 'Si le glisser ne marche pas : copie le code, fais un clic droit sur la barre de favoris > « Ajouter une page… », et colle le code dans « URL ».'),
      h('div', { class: 'row' }, copie, copieMsg),
      h('p', { class: 'muted' }, 'Si tu changes les réglages, refais le favori (supprime l\'ancien).')),
    h('footer', {}, `Confirmation de RDV ${__VERSION__}`),
  );
  for (const el of app.querySelectorAll('.glow')) lueur(el);
  maj();
}

lueur(document.querySelector('.shot'));
render();
