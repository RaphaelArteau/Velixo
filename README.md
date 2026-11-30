# Carte HubSpot : Transaction partenaire

Application HubSpot (carte CRM en React/TypeScript + backend Express) pour créer une transaction partenaire au prorata à partir d'une fiche de transaction, sans doublon et en conservant les contacts, entreprises, libellés d'association et lignes de produits.

## Installation et démarrage

Prérequis : Node.js 20+ et `@hubspot/cli` authentifié sur votre compte développeur HubSpot (avec un compte de test déjà peuplé via `seed-hubspot.mjs`).

```bash
cp .env.example .env
# Renseigner HUBSPOT_ACCESS_TOKEN dans .env (jeton du compte de test)

npm install
hs project install-deps
hs project upload
```

Lancer ensuite le projet dans deux terminaux :

```bash
# Terminal 1 : backend local (port 8787)
npm run dev:server

# Terminal 2 : carte HubSpot avec proxy local.json
hs project dev
```

Commandes de vérification :

```bash
npm test              # 27 tests unitaires (Vitest)
npm run typecheck     # Vérification TypeScript (backend, carte et tests)
hs project validate   # Validation de la configuration HubSpot
```

## Structure du projet

```text
├── backend/
│   ├── server.ts                # API Express (/api/deal-state, /api/partner-deal)
│   ├── partnerDealService.ts    # Création, garde anti-doublon et rollback
│   ├── utils.ts                 # Client HubSpot (retries 429/5xx) et associations v4
│   └── labels.ts                # Messages d'erreur orientés utilisateur
├── src/app/
│   ├── app-hsmeta.json          # Scopes CRM et URLs autorisées
│   ├── local.json               # Proxy local HubSpot -> localhost:8787
│   └── cards/
│       ├── PartnerDealCard.tsx  # Carte CRM (chargement, erreurs, 3 états)
│       └── status_components/   # Vues des 3 états et calculs partagés (calculations.ts)
└── tests/
    ├── calculations.test.ts     # Prix, arrondi à la demie, rabais, montant, date +15 j
    └── partnerDealService.test.ts # Pipeline, doublon, concurrence, rollback, retry 429
```

## Choix de conception

### Backend Express intégré au dépôt

J'ai d'abord regardé ce que HubSpot offrait nativement côté serveur. Sur un compte développeur gratuit, il n'y a pas vraiment de backend inclus, et les fonctions serverless (les `app-function`) sont bloquées au déploiement quand on a un compte gratuit. Il fallait donc un backend séparé, et je vois donc deux choix, soit l'héberger sur mon serveur personnel ou le garder directement dans le projet.

J'ai choisi de garder le backend dans le dépôt. Comme l'équipe de Velixo n'a pas accès directement à mon compte de test de Hubspot (de ce que j'ai compris) et devra de toute façon exécuter le projet en local si elle veut le tester, avoir tout au même endroit évite une boîte noire externe. J'ai choisi Express parce que c'est léger pour un petit projet comme celui-ci et que je le connais déjà bien, ce qui m'a aidé à facilement lire le code et à le garder propre.

### Calculs partagés

La logique de prorata, d'arrondi et de date vit dans un seul fichier (`src/app/cards/status_components/utils/calculations.ts`), partagé par la view React que par le backend Express. Les montants sont convertis en cents entiers pour éviter les erreurs de virgule flottante en JavaScript (par exemple `333,33 × 50 % = 166,665` arrondi à `166,67`, et `1999,99 × 50 % = 999,995` arrondi à `1000,00`). L'aperçu affiché au représentant correspond donc toujours exactement à ce qui est enregistré dans HubSpot.

### Prévention des doublons en trois couches

La protection contre les clics rapides et les doubles onglets repose sur trois garde-fous :

- Côté interface, un verrou synchrone (`submitLockRef`) combiné au `LoadingButton` bloque un second clic avant même le prochain rendu React.
- Côté serveur, un `Set` en mémoire (`dealQueue`) bloque immédiatement une deuxième requête qui arriverait pendant qu'une première création est déjà en cours pour la même transaction (réponse `409`).
- Toujours côté serveur, avant toute création, le backend vérifie les associations v4 (`Partner deal`) et le pipeline `Partner deals`. Les associations v4 sont cohérentes immédiatement, contrairement à l'API de recherche HubSpot qui a parfois quelques secondes de délai d'indexation.

Une limite assumée : `dealQueue` est en mémoire. Sur une seule instance Node, c'est amplement suffisant. Si le service tournait un jour sur plusieurs conteneurs en parallèle, il faudrait remplacer ce `Set` par un verrou partagé (une contrainte unique PostgreSQL ou Redis).

### Sécurité et gestion des erreurs

Aucun jeton n'est versionné (`.env` est dans `.gitignore`, seul `.env.example` est suivi). Les propriétés copiées passent par une liste blanche configurable (`COPYABLE_DEAL_PROPERTIES` : `dealtype`, `hubspot_owner_id`, `description`), donc `internal_notes` n'est jamais lue ni copiée. Le serveur vérifie aussi que le pourcentage est un entier entre 1 et 99 et que l'entreprise choisie a bien `type = PARTNER`. Les appels HubSpot gèrent les codes `429` (en respectant `Retry-After` avec backoff exponentiel) et les erreurs `5xx`, et les erreurs techniques (`403`, `404`, `429`, `500`) sont traduites en messages simples en français pour les représentants.

## Hypothèses sur les points ouverts

**Transaction source sans montant.** Si une transaction n'a ni lignes de produits ni montant renseigné, `calculateEstimatedAmountCents` retourne `null`. L'aperçu affiche `—` et la propriété `amount` n'est pas envoyée à HubSpot. Je préfère laisser le champ vide plutôt que d'écrire `0,00 $` et fausser des rapports.

**Transaction source sans date de fermeture.** Même logique : `addDaysUtc` retourne `null`, l'aperçu affiche `—` et `closedate` est omise à la création. Inventer une date comme « aujourd'hui + 15 jours » risquerait de polluer les prévisions de vente.

**Écart d'arrondi entre les lignes et le montant global.** Sur la transaction A à 50 %, la somme des trois lignes proratisées (`7 500,00 + 1 125,00 + 500,01`, avec `333,33 × 50 %` arrondi à `166,67` sur 3 unités) donne `9 125,01 $`, alors que `18 249,99 × 50 %` arrondi au cent donne `9 125,00 $`. Conformément à l'exigence 6, la somme des lignes après rabais fait foi (`9 125,01 $`), et l'aperçu utilise la même fonction pour éviter toute différence entre ce que le représentant voit et ce qui est créé. Note connexe : si une ligne de produits possède à la fois un rabais en pourcentage (`hs_discount_percentage`) et un rabais fixe (`discount`), le pourcentage a priorité dans le calcul comme dans l'envoi à HubSpot.

**Échec partiel à mi-chemin.** Si la transaction partenaire est créée mais que la création en lot des lignes de produits échoue (ou reste incomplète), le backend lance un rollback compensatoire : il archive les lignes déjà créées (`line_items/batch/archive`) puis la transaction incomplète (`DELETE /crm/v3/objects/deals/{id}`), et renvoie un message clair invitant à réessayer. Sans ça, une transaction cassée resterait liée à la source et empêcherait le représentant de recommencer.

## Ce que je ferais ensuite avec plus de temps

- Adapter la carte à plusieurs emplacements, notamment l'onglet central (`crm.record.tab`) en plus de la colonne de droite. Dans la vue large, j'afficherais un aperçu détaillé ligne par ligne (prix original, prix proratisé, rabais) avant la confirmation.
- Ajouter une détection de dérive (ou une synchronisation) quand le montant ou les lignes de la transaction source sont modifiés après la création de la transaction partenaire, par exemple en affichant un avertissement sur la carte avec une action de mise à jour.
- Pour une vraie mise en production : déployer le backend en HTTPS (Docker sur Azure ou AWS) avec vérification cryptographique `X-HubSpot-Signature-v3`, passer le verrou `dealQueue` sur PostgreSQL ou Redis pour le multi-instances, et ajouter la pagination au-delà de 100 entreprises partenaires ou lignes de produits.

## Retour sur l'exercice

J'ai trouvé que c'était une excellente façon d'évaluer un développeur pour ce poste. Le fait de le faire sans supervision avec une deadline d'une semaine ressemble beaucoup à un vrai mandat en entreprise, pas à un casse-tête artificiel.

Comme l'utilisation d'outils d'IA était autorisée, je m'en suis servi. Exactement comme dans la vraie vie, la première version générée par l'IA ne me semblait pas bonne. C'était trop complexe à lire et trop spaghetti pour le besoin réel. Comme je l'aurais fait en poste, je suis reparti de zéro en gardant la main sur la structure et en supervisant de plus près jusqu'à obtenir un résultat simple que je comprends de bout en bout. Je pense que ça reflète bien la façon dont je travaillerais chez Velixo.
