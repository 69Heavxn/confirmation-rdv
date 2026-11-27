# Confirmation de RDV

Favori Salesforce qui rédige le mail de confirmation de RDV, prêt à coller dans Outlook.

Sur la fiche du client, le favori ouvre un panneau :

- civilité et nom du client déjà remplis (lus sur la fiche) ;
- on choisit **Visio** ou **Physique** (RDV dans nos bureaux) ;
- on choisit le consultant, la date et l'heure ;
- en visio, on colle le lien de la réunion Teams (le lien seul, ou tout le bloc Teams copié depuis le RDV Outlook) ;
- en physique, l'adresse du bureau du consultant est déjà choisie (on peut en prendre une autre) ;
- **Copier le mail** copie le mail mis en forme (police Aptos 11, liens cliquables) ; **Copier l'objet** copie l'objet.

## Installer

1. Ouvrir la page du site (GitHub Pages).
2. Dans « Réglages », indiquer l'objet du mail et les consultants (prénom NOM, e-mail, téléphone, consultant ou consultante, adresse du bureau pour les RDV physiques).
3. Glisser le bouton « Confirmation RDV » dans la barre de favoris.

Les réglages ne sont pas dans ce dépôt : ils restent dans le navigateur et sont copiés dans le favori.
Un lien d'installation de la forme `…/#config=…` peut les pré-remplir (la partie après `#` n'est jamais envoyée au serveur).

## Développer

```bash
npm install
npm test        # mail, dates, nom de famille, lien Teams
npm run build   # écrit docs/ (page + favori)
```

`test/fiche-test.html` est une fausse fiche Salesforce pour essayer le favori en local (`?lwc` pour la variante « composant »).
