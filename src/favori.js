// Favori « Confirmation RDV » : sur la fiche Salesforce, ouvre un panneau qui
// rédige le mail de confirmation (civilité et nom du client déjà remplis).
// On choisit le consultant, la date, l'heure, on colle le lien Teams, puis on
// copie le mail et l'objet pour les coller dans Outlook.
import { parseName, civiliteOf, nomDeFamille } from './text.js';
import { mailLines, toHtml, toText, HEURES, FONT, lienTeams, lienValide, estTeams } from './mail.js';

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
.p { position: fixed; top: 96px; right: 16px; z-index: 2147483000; width: 412px; max-width: calc(100vw - 32px); max-height: calc(100vh - 112px); overflow: auto;
  background: radial-gradient(ellipse 260px 140px at 50% 0, rgba(124,145,182,.14), transparent 70%), #05060f;
  color: #9da7ba; border: 1px solid rgba(186,207,247,.14); border-radius: 16px; color-scheme: dark;
  box-shadow: rgba(216,236,248,.2) 0 1px 1px 0 inset, rgba(168,216,245,.06) 0 24px 48px 0 inset, 0 16px 48px rgba(5,6,15,.45);
  font: 400 14px/20px "Untitled Sans", "Inter", system-ui, -apple-system, "Segoe UI", sans-serif; padding: 16px 20px 20px;
  scrollbar-color: rgba(186,207,247,.18) transparent; }
header { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
h1 { flex: 1; margin: 0; font: 500 20px/26px "aeonikPro", "Manrope", system-ui, -apple-system, "Segoe UI", sans-serif;
  background: linear-gradient(180deg, #d8ecf8, #98c0ef); -webkit-background-clip: text; background-clip: text; color: transparent;
  filter: drop-shadow(0 2px 12px rgba(174,207,242,.24)); }
.x { width: 30px; height: 30px; border: 0; border-radius: 9999px; background: none; color: #81899b; font-size: 20px; line-height: 1; cursor: pointer;
  transition: background-color .45s cubic-bezier(.6,.6,0,1), color .45s cubic-bezier(.6,.6,0,1); }
.x:hover { background: rgba(186,214,247,.06); color: #d1e4fa; }
label { display: block; margin-top: 12px; color: #81899b; font-size: 12px; line-height: 16px; }
.row { display: flex; gap: 8px; margin-top: 5px; }
.row > * { min-width: 0; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
input, select { font: inherit; font-size: 14px; color: #d1e4fa; height: 36px; padding: 0 10px; border: 1px solid rgba(186,207,247,.12); border-radius: 10px;
  background: rgba(186,214,247,.04); width: 100%; margin-top: 5px;
  transition: border-color .45s cubic-bezier(.6,.6,0,1), background-color .45s cubic-bezier(.6,.6,0,1); }
input::placeholder { color: rgba(199,211,234,.38); }
input:hover, select:hover { background: rgba(186,214,247,.06); }
.row input, .row select { margin-top: 0; }
.row select { width: 122px; flex: none; }
input:focus, select:focus { outline: 2px solid rgba(194,204,255,.3); outline-offset: 1px; border-color: rgba(194,204,255,.4); }
option { background: #10121d; color: #d1e4fa; }
.note { font-size: 12px; line-height: 16px; color: #e8c27a; margin-top: 5px; }
.note:empty { display: none; }
.btns { display: flex; gap: 8px; margin-top: 16px; }
.btns button { height: 36px; padding: 0 16px; border: 0; border-radius: 9999px; font: inherit; font-size: 14px; cursor: pointer; color: #d1e4fa;
  background: rgba(186,214,247,.06); box-shadow: rgba(186,215,247,.12) 0 0 0 1px inset; backdrop-filter: blur(4px);
  transition: background-color .45s cubic-bezier(.6,.6,0,1), box-shadow .45s cubic-bezier(.6,.6,0,1); }
.btns button:hover { background: rgba(186,214,247,.1); box-shadow: rgba(194,204,255,.28) 0 0 0 1px inset; }
.btns button:focus-visible { outline: 2px solid rgba(194,204,255,.3); outline-offset: 2px; }
.go { flex: 1; font-weight: 500 !important; background: rgba(186,214,247,.1) !important; box-shadow: rgba(194,204,255,.45) 0 0 0 1px inset, 0 0 24px rgba(152,192,239,.18) !important; }
.go:hover { background: rgba(186,214,247,.14) !important; }
.msg { font-size: 13px; line-height: 18px; margin-top: 10px; }
.msg:empty { display: none; }
.msg.ok { color: #94dbb0; }
.msg.err { color: #f2a9a9; }
.ap { margin-top: 16px; border-top: 1px solid rgba(186,207,247,.08); padding-top: 12px; }
.ap > div:first-child { font-size: 12px; line-height: 16px; color: #81899b; margin-bottom: 8px; }
.mail { ${FONT}; line-height: 1.35; color: #000; background: #fff; border-radius: 12px; padding: 12px 14px; user-select: text;
  box-shadow: rgba(186,207,247,.2) 0 0 0 1px; }
.mail p { margin: 0; }
.mail a { color: #0563c1; }
.mail .trou { color: #8a5300; background: #fff1d6; border-radius: 3px; }
`;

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
  const msg = h('div', { class: 'msg', role: 'status' });
  const mail = h('div', { class: 'mail' });

  const fermer = () => host.remove();
  const valeurs = () => ({
    civilite: civ.value, nom: nom.value, consultant: CFG.consultants[cons.value], date: date.value, heure: heure.value,
    teams: lienValide(teams.value.trim()) ? teams.value.trim() : '',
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
  for (const el of [civ, nom, cons, date, heure, teams]) el.addEventListener('input', apercu);

  async function copierMail() {
    const v = valeurs();
    const manque = [
      !v.civilite && 'la civilité', !v.nom.trim() && 'le nom', !v.consultant && 'le consultant',
      !v.date && 'la date', !v.heure && 'l\'heure', !v.teams && 'le lien Teams',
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

  root.append(st, h('div', { class: 'p', role: 'dialog', 'aria-label': 'Confirmation de RDV' },
    h('header', {}, h('h1', {}, 'Confirmation de RDV'), h('button', { class: 'x', title: 'Fermer', 'aria-label': 'Fermer', onclick: fermer }, '×')),
    h('label', {}, 'Client', h('div', { class: 'row' }, civ, nom)),
    h('label', {}, 'Consultant', cons),
    h('div', { class: 'two' }, h('label', {}, 'Date', date), h('label', {}, 'Heure', heure)),
    h('label', {}, 'Lien de la réunion Teams', teams, teamsNote),
    h('div', { class: 'btns' },
      h('button', { class: 'go', onclick: copierMail }, 'Copier le mail'),
      h('button', { class: 'sub', onclick: copierObjet }, 'Copier l\'objet')),
    msg,
    h('div', { class: 'ap' }, h('div', {}, 'Aperçu'), mail)));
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
