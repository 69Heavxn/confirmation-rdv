import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseName, civiliteOf, nomDeFamille } from '../src/text.js';
import { dateFr, heureFr, mailLines, toHtml, toText, lienTeams, lienValide, HEURES } from '../src/mail.js';

const NB = ' ';
const claire = { nom: 'Claire MARTIN', email: 'claire.martin@exemple.fr', tel: '01 23 45 67 89', feminin: true };
const paul = { nom: 'Paul DURAND', email: 'paul.durand@exemple.fr', tel: '06 00 00 00 00', feminin: false };
const TEAMS = 'https://teams.microsoft.com/meet/123456789?p=abcDEF';

test('date et heure en français', () => {
  assert.equal(dateFr('2026-12-16'), 'mercredi 16 décembre 2026');
  assert.equal(dateFr('2027-01-01'), 'vendredi 1er janvier 2027');
  assert.equal(dateFr('2026-02-30'), '');
  assert.equal(dateFr(''), '');
  assert.equal(heureFr('10:00'), `10${NB}:00`);
  assert.equal(HEURES[0], '09:00');
  assert.equal(HEURES.at(-1), '17:30');
  assert.equal(HEURES.length, 18);
});

test('nom de famille', () => {
  assert.equal(nomDeFamille('Jeanne DUPONT'), 'DUPONT');
  assert.equal(nomDeFamille('Jean-Pierre DE LA TOUR'), 'DE LA TOUR');
  assert.equal(nomDeFamille('DUPONT Jeanne'), 'DUPONT');
  assert.equal(nomDeFamille('Jeanne M. DUPONT'), 'DUPONT');
  assert.equal(nomDeFamille('Jeanne Dupont'), 'Dupont');
  assert.equal(nomDeFamille('LEROY'), 'LEROY');
  assert.equal(nomDeFamille(''), '');
  assert.deepEqual(parseName('Mme Jeanne DUPONT'), { civilite: 'Madame', nom: 'Jeanne DUPONT' });
  assert.deepEqual(parseName('M. Paul ANCIEN'), { civilite: 'Monsieur', nom: 'Paul ANCIEN' });
  assert.equal(parseName('Marc DURAND').civilite, '');
  assert.equal(civiliteOf('Mme'), 'Madame');
  assert.equal(civiliteOf('Mr.'), 'Monsieur');
});

test('le mail suit le modèle', () => {
  const lines = mailLines({ civilite: 'Madame', nom: 'Leroy', consultant: paul, date: '2026-12-16', heure: '10:00', teams: TEAMS });
  const txt = toText(lines).split('\r\n');
  assert.deepEqual(txt, [
    'Chère Madame LEROY,',
    '',
    `Je vous confirme votre rendez-vous en visioconférence le mercredi 16 décembre 2026 à 10${NB}:00, avec notre consultant, Paul DURAND.`,
    '',
    `1. ÉTAPE PRÉALABLE${NB}: Transmission de votre relevé de carrière`,
    `Pour permettre une analyse exhaustive de votre situation, merci de transmettre votre relevé de carrière à jour avant le rendez-vous directement à${NB}: paul.durand@exemple.fr.`,
    '',
    `Besoin d'aide${NB}? Vous trouverez en pièces jointes les guides pour télécharger ce document sur Info-Retraite ou l’Assurance Retraite.`,
    '',
    '2. CONNEXION LE JOUR J',
    `Veuillez cliquer ici pour rejoindre l'échange. ${TEAMS}`,
    `Contact direct du consultant${NB}: 06 00 00 00 00.`,
    '',
    'Je reste à votre disposition pour toute précision.',
    '',
    'Bien cordialement,',
  ]);
});

test('consultante, Monsieur, liens dans le HTML', () => {
  const lines = mailLines({ civilite: 'Monsieur', nom: 'de la tour', consultant: claire, date: '2027-01-01', heure: '14:30', teams: TEAMS + '&x=<1>' });
  const txt = toText(lines);
  assert.match(txt, /^Cher Monsieur DE LA TOUR,/);
  assert.match(txt, /avec notre consultante, Claire MARTIN\./);
  assert.match(txt, /Contact direct de la consultante : 01 23 45 67 89\./);
  const html = toHtml(lines);
  assert.match(html, /font-family:Aptos,sans-serif;font-size:11pt/);
  assert.match(html, /<a href="mailto:claire\.martin@exemple\.fr">claire\.martin@exemple\.fr<\/a>\./);
  assert.match(html, /<a href="https:\/\/teams\.microsoft\.com\/meet\/123456789\?p=abcDEF&amp;x=&lt;1&gt;">Veuillez cliquer ici pour rejoindre l'échange\.<\/a>/);
  assert.equal((html.match(/<p /g) || []).length, 16);
  assert.equal((html.match(/>&nbsp;<\/p>/g) || []).length, 6);
  assert.doesNotMatch(html, /Bien à vous/);
});

test('RDV physique : dans nos bureaux, à l\'adresse du bureau', () => {
  const adresse = '10 rue Exemple, 75000 Paris (2e étage)';
  const lines = mailLines({ mode: 'physique', civilite: 'Madame', nom: 'Leroy', consultant: claire, date: '2026-12-08', heure: '10:00', teams: TEAMS, adresse });
  const txt = toText(lines).split('\r\n');
  assert.equal(txt[2], `Je vous confirme votre rendez-vous dans nos bureaux le mardi 8 décembre 2026 à 10${NB}:00, avec notre consultante, Claire MARTIN.`);
  assert.deepEqual(txt.slice(9, 12), ['2. RENDEZ-VOUS LE JOUR J', `Au ${adresse}`, `Contact direct de la consultante${NB}: 01 23 45 67 89.`]);
  assert.equal(txt.length, 16);
  const html = toHtml(lines);
  assert.doesNotMatch(html, /teams|Veuillez cliquer/);
  assert.equal((html.match(/<a /g) || []).length, 1);
  assert.match(toText(mailLines({ mode: 'physique', consultant: paul })), /\nAu \[adresse du bureau\]\r/);
  // sans mode : visio, comme avant
  assert.match(toText(mailLines({ civilite: 'Madame', nom: 'x', consultant: paul })), /en visioconférence/);
});

test('ce qui manque est signalé dans l\'aperçu', () => {
  const txt = toText(mailLines({ civilite: '', nom: '', consultant: null, date: '', heure: '', teams: '' }));
  for (const q of ['civilité', 'nom', 'date', 'heure', 'consultant', 'lien Teams', 'téléphone']) assert.ok(txt.includes(`[${q}]`), q);
});

test('lien Teams collé', () => {
  assert.equal(lienTeams('', TEAMS), TEAMS);
  assert.equal(lienTeams('', `  ${TEAMS}.  `), TEAMS);
  // bloc Teams copié depuis Outlook : on prend « Rejoindre la réunion », pas « Options de réunion »
  const bloc = `<p><a href="https://teams.microsoft.com/meetingOptions/?organizerId=1&amp;tenantId=2">Options de réunion</a></p>
    <p><a href="${TEAMS.replace('&', '&amp;')}">Rejoindre la réunion maintenant</a></p>
    <p><a href="https://aka.ms/JoinTeamsMeeting">Besoin d'aide ?</a></p>`;
  assert.equal(lienTeams(bloc, 'Rejoindre la réunion maintenant'), TEAMS);
  const ancien = 'https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc%40thread.v2/0?context=%7b%7d';
  assert.equal(lienTeams(`<a href="https://teams.microsoft.com/meetingOptions/?x=1">o</a> <a href="${ancien}">r</a>`, ''), ancien);
  // lien « Safe Links »
  const safe = 'https://eur01.safelinks.protection.outlook.com/?url=' + encodeURIComponent(TEAMS) + '&data=05';
  assert.equal(lienTeams('', safe), TEAMS);
  assert.equal(lienTeams('', 'pas de lien'), '');
  assert.ok(lienValide(TEAMS));
  assert.ok(!lienValide('teams.microsoft.com/meet/1'));
  assert.ok(!lienValide('https://a b'));
});
