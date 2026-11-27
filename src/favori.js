// Favori « Confirmation RDV » : sur la fiche Salesforce, ouvre un panneau qui
// rédige le mail de confirmation (civilité et nom du client déjà remplis).
// On choisit visio ou RDV physique, le consultant, la date, l'heure, puis le lien
// Teams (visio) ou le bureau (physique), et on copie le mail et l'objet pour Outlook.
import { parseName, civiliteOf, nomDeFamille } from './text.js';
import { mailLines, toHtml, toText, HEURES, FONT, lienTeams, lienValide, estTeams } from './mail.js';
import { lueur } from './lueur.js';

// réglages (objet, consultants) mis dans le favori par la page d'installation
const CFG = JSON.parse(decodeURIComponent('__CONFIG__'));
const ID = 'confirmation-rdv-panneau';

// ---------- lecture de la fiche ----------

function* elements(root) {
  const stack = [root];
  while (stack.length) {
    const walker = document.createTreeWalker(stack.pop(), NodeFilter.SHOW_ELEMENT);
    for (let el = walker.currentNode; el; el = walker.nextNode()) {
      if (el.nodeType !== 1) continue;
      yield el;
      if (el.shadowRoot) stack.push(el.shadowRoot);
    }
  }
}
// Salesforce garde les fiches des autres onglets dans la page : on ne lit que ce qui est visible
const visible = (el) => {
  try { return el.checkVisibility ? el.checkVisibility({ visibilityProperty: true }) : el.getClientRects().length > 0; } catch { return true; }
};
// texte affiché d'un élément, composants Salesforce compris (shadow DOM), sans doublons
function text(el) {
  const vus = new Set();
  const parts = [];
  const stack = [el];
  while (stack.length && parts.length < 400) {
    const root = stack.pop();
    let w;
    try { w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT); } catch { continue; }
    for (let n = w.currentNode; n; n = w.nextNode()) {
      if (n.nodeType === 3) {
        if (!vus.has(n)) { vus.add(n); parts.push(n.data); }
      } else if (n.shadowRoot && n.shadowRoot !== root) stack.push(n.shadowRoot);
    }
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}
const parent = (el) => el.parentElement || (el.parentNode && el.parentNode.host) || null;
const prop = (el, k) => { try { const v = el[k]; return typeof v === 'string' ? v.trim() : ''; } catch { return ''; } };
const compact = (s) => String(s || '').replace(/\s+/g, '').toLocaleLowerCase('fr-FR');

// nom en tête de fiche (ancienne et nouvelle version de l'en-tête Salesforce)
function lireEnTete() {
  const sels = ['records-highlights2 lightning-formatted-name', 'records-lwc-highlights-panel lightning-formatted-name',
    'records-highlights2 h1', 'force-highlights2 h1', 'records-lwc-highlights-panel h1',
    '.slds-page-header__title lightning-formatted-name', 'h1.slds-page-header__title', '.slds-page-header__title'];
  for (const sel of sels) {
    for (const el of elements(document)) {
      if (!el.matches(sel) || !visible(el)) continue;
      const t = text(el);
      if (t && t.length < 80) return el;
    }
  }
  return null;
}

// Le nom de l'onglet (« Jeanne DUPONT ») est affiché sur la fiche avec la civilité
// devant (« Madame Jeanne DUPONT », en tête ou dans « Nom complet ») : on la lit là.
function civiliteDevant(nomComplet) {
  const cible = compact(nomComplet);
  const mot = String(nomComplet).trim().split(/\s+/).pop().toLocaleLowerCase('fr-FR');
  if (!cible || !mot) return '';
  const roots = [document];
  for (const el of elements(document)) if (el.shadowRoot) roots.push(el.shadowRoot);
  const vus = new Set();
  for (const root of roots) {
    let w;
    try { w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); } catch { continue; }
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (vus.has(n) || !n.data.toLocaleLowerCase('fr-FR').includes(mot)) continue;
      vus.add(n);
      let b = n.parentElement || (n.parentNode && n.parentNode.host);
      for (let i = 0; b && i < 4; b = parent(b), i++) {
        const t = compact(text(b));
        if (t.length > cible.length + 20) break;
        if (t.length > cible.length && t.endsWith(cible)) {
          const c = civiliteOf(t.slice(0, t.length - cible.length));
          if (c && visible(b)) return c;
        }
      }
    }
  }
  return '';
}

// champ « Civilité » (ou « Nom complet », qui commence par la civilité)
function lireChampCivilite() {
  for (const el of elements(document)) {
    if (!el.matches('.slds-form-element__label, .test-id__field-label, label, dt') || !visible(el)) continue;
    const lbl = text(el);
    if (!/^(civilit[ée]|salutation|nom complet)$/i.test(lbl)) continue;
    for (let box = parent(el); box; box = parent(box)) {
      if (box.matches && box.matches('.slds-form-element, records-record-layout-item, force-record-layout-item, .slds-form__item')) {
        const c = civiliteOf(text(box).replace(lbl, '').trim());
        if (c) return c;
        break;
      }
    }
  }
  return '';
}

function lireClient() {
  // titre de l'onglet : « Jeanne DUPONT | Piste | Salesforce »
  const t0 = document.title.split('|')[0].trim();
  const titre = /salesforce/i.test(t0) ? '' : t0;
  const el = lireEnTete();
  const enTete = parseName(el ? text(el) : '');
  // le titre est le nom le plus propre s'il correspond à l'en-tête (qui peut contenir « Piste »)
  const nomComplet = titre && (!el || compact(text(el)).includes(compact(titre))) ? titre : (enTete.nom || titre);
  // le composant Salesforce connaît parfois le nom de famille et la civilité tout seuls
  const nomComposant = el ? prop(el, 'lastName') : '';
  const civilite = enTete.civilite || (el ? civiliteOf(prop(el, 'salutation')) : '')
    || (nomComplet ? civiliteDevant(nomComplet) : '') || lireChampCivilite();
  return { civilite, nom: nomComposant || nomDeFamille(nomComplet) };
}

// ---------- copie ----------

// copie le mail mis en forme (liens compris) ; Outlook garde la mise en forme au collage
async function copier(html, txt) {
  let ok = false;
  const onCopy = (e) => {
    if (html) e.clipboardData.setData('text/html', html);
    e.clipboardData.setData('text/plain', txt);
    e.preventDefault();
    e.stopImmediatePropagation();
    ok = true;
  };
  document.addEventListener('copy', onCopy, true);
  try { document.execCommand('copy'); } catch { /* rien */ }
  document.removeEventListener('copy', onCopy, true);
  if (ok) return true;
  try {
    const item = { 'text/plain': new Blob([txt], { type: 'text/plain' }) };
    if (html) item['text/html'] = new Blob([html], { type: 'text/html' });
    await navigator.clipboard.write([new ClipboardItem(item)]);
    return true;
  } catch { return false; }
}

// ---------- panneau ----------

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false && k !== '') el.append(k);
  return el;
}

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.p { position: fixed; top: 96px; right: 16px; z-index: 2147483000; width: 412px; max-width: calc(100vw - 32px); isolation: isolate;
  background: #0f1011; color: #d0d6e0; border: 1px solid #23252a; border-radius: 12px; color-scheme: dark;
  box-shadow: inset 0 1px 0 rgba(255,255,255,.05), 0 16px 48px rgba(0,0,0,.38), 0 2px 8px rgba(0,0,0,.22);
  font: 400 14px/1.5 "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
.in { max-height: calc(100vh - 112px); overflow: auto; padding: 14px 18px 18px; border-radius: inherit; scrollbar-color: #34343a transparent; }
.p::before, .p::after { content: ""; position: absolute; border-radius: inherit; pointer-events: none; opacity: 0; transition: opacity .5s ease; }
.p::before { inset: -1px; padding: 1px; z-index: 2;
  background: radial-gradient(200px circle at var(--x, 50%) var(--y, 0px), rgba(130,143,255,.75), rgba(130,143,255,0) 70%);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; }
.p::after { inset: 0; z-index: -1; background: radial-gradient(360px circle at var(--x, 50%) var(--y, 0px), rgba(130,143,255,.05), transparent 70%); }
@media (hover: hover) { .p:hover::before, .p:hover::after { opacity: 1; } }
header { display: flex; align-items: center; gap: 10px; margin-bottom: 2px; }
.mark { display: grid; place-items: center; width: 22px; height: 22px; border-radius: 6px; background: #5e6ad2; flex: none; }
h1 { flex: 1; margin: 0; color: #f7f8f8; font-size: 15px; font-weight: 600; line-height: 22px; letter-spacing: -.2px; }
.x { width: 28px; height: 28px; border: 0; border-radius: 6px; background: none; color: #8a8f98; font: inherit; font-size: 18px; line-height: 1; cursor: pointer;
  transition: background-color .2s ease, color .2s ease; }
.x:hover { background: #191a1b; color: #f7f8f8; }
.x:focus-visible { outline: 2px solid rgba(94,105,209,.5); }
[hidden] { display: none !important; }
.seg { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; margin-top: 12px; padding: 2px; border: 1px solid #23252a; border-radius: 8px; background: #141516; }
.seg button { height: 28px; border: 0; border-radius: 6px; background: none; color: #8a8f98; font: inherit; font-size: 13px; font-weight: 500; cursor: pointer;
  transition: background-color .25s ease, color .25s ease, box-shadow .25s ease; }
.seg button:hover { color: #d0d6e0; }
.seg button[aria-pressed="true"] { background: #232326; color: #f7f8f8; box-shadow: inset 0 1px 0 rgba(255,255,255,.06), 0 1px 2px rgba(0,0,0,.3); }
.seg button:focus-visible { outline: none; box-shadow: 0 0 0 2px rgba(94,105,209,.5); }
label { display: block; margin-top: 12px; color: #8a8f98; font-size: 12px; font-weight: 500; line-height: 16px; }
.row { display: flex; gap: 8px; margin-top: 6px; }
.row > * { min-width: 0; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
input, select { width: 100%; height: 34px; margin-top: 6px; padding: 0 10px; border: 1px solid #23252a; border-radius: 8px; background: #141516;
  color: #f7f8f8; font: inherit; font-size: 14px;
  transition: border-color .2s ease, background-color .2s ease, box-shadow .2s ease; }
input::placeholder { color: #62666d; }
input:hover, select:hover { border-color: #34343a; background: #18191a; }
input:focus, select:focus { outline: none; border-color: #34343a; box-shadow: 0 0 0 2px rgba(94,105,209,.5); }
.row input, .row select { margin-top: 0; }
.row select { width: 122px; flex: none; }
option { background: #18191a; color: #f7f8f8; }
.note { margin-top: 6px; color: #f2c94c; font-size: 12px; line-height: 16px; }
.note:empty { display: none; }
.btns { display: flex; gap: 8px; margin-top: 16px; }
.btns button { height: 34px; padding: 0 14px; border: 1px solid #23252a; border-radius: 8px; background: #141516; color: #f7f8f8;
  font: inherit; font-size: 14px; font-weight: 500; cursor: pointer;
  transition: background-color .2s ease, border-color .2s ease, box-shadow .2s ease, transform .2s ease; }
.btns button:hover { border-color: #34343a; background: #191a1b; }
.btns button:active { transform: translateY(1px); }
.btns button:focus-visible { outline: none; box-shadow: 0 0 0 2px rgba(94,105,209,.5); }
.btns .go { flex: 1; border-color: transparent; background: #5e6ad2; color: #fff; box-shadow: inset 0 1px 0 rgba(255,255,255,.14); }
.btns .go:hover { border-color: transparent; background: #828fff; }
.btns .go:focus-visible { box-shadow: inset 0 1px 0 rgba(255,255,255,.14), 0 0 0 2px rgba(94,105,209,.5); }
.msg { margin-top: 10px; font-size: 13px; line-height: 18px; }
.msg:empty { display: none; }
.msg.ok { color: #27a644; }
.msg.err { color: #eb5757; }
.ap { margin-top: 16px; padding-top: 12px; border-top: 1px solid #23252a; }
.ap > div:first-child { margin-bottom: 8px; color: #8a8f98; font-size: 12px; font-weight: 500; line-height: 16px; }
.mail { ${FONT}; line-height: 1.35; color: #000; background: #fff; border-radius: 8px; padding: 12px 14px; user-select: text; }
.mail p { margin: 0; }
.mail a { color: #0563c1; }
.mail .trou { color: #8a5300; background: #fff1d6; border-radius: 3px; }
@media (prefers-reduced-motion: reduce) { *, .p::before, .p::after { transition: none !important; } }
`;

// petite enveloppe blanche du titre (sans innerHTML)
function enveloppe() {
  const ns = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs) => {
    const n = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  const trait = { fill: 'none', stroke: '#fff', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const svg = el('svg', { viewBox: '0 0 16 16', width: '13', height: '13', 'aria-hidden': 'true' });
  svg.append(el('rect', { x: '2', y: '3.5', width: '12', height: '9', rx: '1.8', ...trait }), el('path', { d: 'M2.8 4.6L8 8.4l5.2-3.8', ...trait }));
  return svg;
}

function ouvrir(client) {
  const host = h('div', { id: ID });
  const root = host.attachShadow({ mode: 'open' });
  // les raccourcis clavier de Salesforce ne doivent pas réagir quand on tape dans le panneau
  for (const t of ['keydown', 'keyup', 'keypress']) host.addEventListener(t, (e) => e.stopPropagation());

  const st = document.createElement('style');
  st.textContent = CSS;

  const civ = h('select', { 'aria-label': 'Civilité' },
    h('option', { value: '' }, 'Civilité…'), h('option', { value: 'Madame' }, 'Madame'), h('option', { value: 'Monsieur' }, 'Monsieur'));
  const nom = h('input', { type: 'text', placeholder: 'NOM', 'aria-label': 'Nom du client', autocomplete: 'off' });
  const cons = h('select', {},
    h('option', { value: '' }, 'Choisir…'),
    CFG.consultants.map((c, i) => h('option', { value: String(i) }, c.nom)));
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const date = h('input', { type: 'date', min: today });
  const heure = h('select', {}, h('option', { value: '' }, 'Choisir…'), HEURES.map((t) => h('option', { value: t }, t)));
  const teams = h('input', { type: 'text', placeholder: 'Coller ici le lien de la réunion Teams', autocomplete: 'off', spellcheck: 'false' });
  const teamsNote = h('div', { class: 'note' });
  // RDV physique : les adresses des bureaux viennent des réglages (une par consultant)
  const adresses = [...new Set(CFG.consultants.map((c) => (c.adresse || '').trim()).filter(Boolean))];
  const bureau = h('select', {}, h('option', { value: '' }, 'Choisir…'), adresses.map((a) => h('option', { value: a }, a)));
  const bureauNote = h('div', { class: 'note' }, adresses.length ? '' : 'Aucune adresse de bureau dans les réglages du favori.');
  let mode = 'visio';
  const btnVisio = h('button', { type: 'button', 'aria-pressed': 'true' }, 'Visio');
  const btnPhysique = h('button', { type: 'button', 'aria-pressed': 'false' }, 'Physique');
  const champTeams = h('label', {}, 'Lien de la réunion Teams', teams, teamsNote);
  const champBureau = h('label', { hidden: true }, 'Adresse du bureau', bureau, bureauNote);
  const msg = h('div', { class: 'msg', role: 'status' });
  const mail = h('div', { class: 'mail' });

  const fermer = () => host.remove();
  const valeurs = () => ({
    mode, civilite: civ.value, nom: nom.value, consultant: CFG.consultants[cons.value], date: date.value, heure: heure.value,
    teams: lienValide(teams.value.trim()) ? teams.value.trim() : '', adresse: bureau.value,
  });
  function choisirMode(m) {
    mode = m;
    btnVisio.setAttribute('aria-pressed', String(m === 'visio'));
    btnPhysique.setAttribute('aria-pressed', String(m === 'physique'));
    champTeams.hidden = m !== 'visio';
    champBureau.hidden = m !== 'physique';
    apercu();
  }
  btnVisio.addEventListener('click', () => choisirMode('visio'));
  btnPhysique.addEventListener('click', () => choisirMode('physique'));
  // le bureau suit le consultant choisi (on peut le changer ; sans adresse, on le choisit)
  cons.addEventListener('change', () => {
    bureau.value = ((CFG.consultants[cons.value] || {}).adresse || '').trim();
    apercu();
  });

  function apercu() {
    msg.textContent = '';
    const marque = (q) => `\u0000${q}\u0000`;
    mail.replaceChildren(...mailLines(valeurs(), marque).map((parts) => {
      if (!parts.length) return h('p', {}, ' ');
      return h('p', {}, parts.flatMap((x) => {
        if (typeof x !== 'string') return [h('a', { href: x.href, target: '_blank', rel: 'noopener' }, x.text)];
        return x.split('\u0000').map((s, i) => (i % 2 ? h('span', { class: 'trou' }, `[${s}]`) : s));
      }));
    }));
    const t = teams.value.trim();
    teamsNote.textContent = !t ? '' : !lienValide(t) ? 'Ce n\'est pas un lien (il doit commencer par https://).'
      : !estTeams(t) ? 'Attention : ce n\'est pas un lien Teams.' : '';
  }

  // on peut coller le lien seul, ou tout le bloc Teams copié depuis le RDV Outlook
  teams.addEventListener('paste', (e) => {
    const html = e.clipboardData.getData('text/html');
    const txt = e.clipboardData.getData('text/plain');
    const lien = lienTeams(html, txt);
    if (lien) {
      e.preventDefault();
      teams.value = lien;
      apercu();
    }
  });
  teams.addEventListener('change', () => {
    const lien = lienTeams('', teams.value);
    if (lien && lien !== teams.value.trim()) teams.value = lien;
    apercu();
  });
  for (const el of [civ, nom, cons, date, heure, teams, bureau]) el.addEventListener('input', apercu);

  async function copierMail() {
    const v = valeurs();
    const manque = [
      !v.civilite && 'la civilité', !v.nom.trim() && 'le nom', !v.consultant && 'le consultant',
      !v.date && 'la date', !v.heure && 'l\'heure',
      v.mode === 'visio' && !v.teams && 'le lien Teams', v.mode === 'physique' && !v.adresse && 'l\'adresse du bureau',
    ].filter(Boolean);
    if (manque.length) {
      msg.className = 'msg err';
      msg.textContent = 'Il manque : ' + manque.join(', ') + '.';
      return;
    }
    const lines = mailLines(v);
    const ok = await copier(toHtml(lines), toText(lines));
    msg.className = ok ? 'msg ok' : 'msg err';
    msg.textContent = ok ? 'Mail copié. Colle-le dans Outlook (Ctrl+V).' : 'La copie n\'a pas marché : sélectionne l\'aperçu et fais Ctrl+C.';
  }
  async function copierObjet() {
    const ok = await copier('', CFG.objet);
    msg.className = ok ? 'msg ok' : 'msg err';
    msg.textContent = ok ? 'Objet copié. Colle-le dans Outlook (Ctrl+V).' : 'La copie n\'a pas marché.';
  }

  const boite = h('div', { class: 'p', role: 'dialog', 'aria-label': 'Confirmation de RDV' }, h('div', { class: 'in' },
    h('header', {}, h('span', { class: 'mark' }, enveloppe()), h('h1', {}, 'Confirmation de RDV'),
      h('button', { class: 'x', title: 'Fermer', 'aria-label': 'Fermer', onclick: fermer }, '×')),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Type de rendez-vous' }, btnVisio, btnPhysique),
    h('label', {}, 'Client', h('div', { class: 'row' }, civ, nom)),
    h('label', {}, 'Consultant', cons),
    h('div', { class: 'two' }, h('label', {}, 'Date', date), h('label', {}, 'Heure', heure)),
    champTeams,
    champBureau,
    h('div', { class: 'btns' },
      h('button', { class: 'go', onclick: copierMail }, 'Copier le mail'),
      h('button', { class: 'sub', onclick: copierObjet }, 'Copier l\'objet')),
    msg,
    h('div', { class: 'ap' }, h('div', {}, 'Aperçu'), mail)));
  lueur(boite);
  root.append(st, boite);
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape') fermer(); });

  // recliquer sur le favori (autre fiche) met à jour le client
  host.majClient = (c) => {
    civ.value = c.civilite || '';
    nom.value = c.nom || '';
    apercu();
  };
  host.majClient(client);
  document.body.append(host);
  (client.nom ? cons : nom).focus();
}

(function main() {
  const client = lireClient();
  const old = document.getElementById(ID);
  if (old && old.majClient) old.majClient(client);
  else ouvrir(client);
})();
