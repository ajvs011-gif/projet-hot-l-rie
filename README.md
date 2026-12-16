# Boutique Hotel Pavillon — Système de gestion

Monorepo backend : `apps/api` (NestJS, Prisma et MySQL). Le front Next.js viendra dans `apps/web`.

## Prérequis et démarrage

- Node.js 22 (`nvm use` lit `.nvmrc`)
- Docker Desktop pour MySQL, ou MySQL 8 local

```bash
cp .env.example .env
cp apps/api/.env.example apps/api/.env
npm install
npm run db:up
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev:api
```

L'API écoute sur `http://localhost:3001`, avec le préfixe `/api/v1`. Vérifiez `/api/v1/health` et ouvrez la documentation Swagger sur `/docs`.

Après une modification des DTO ou des contrats de réponse, régénérez la spécification OpenAPI versionnée avec `npm run build -w api`, puis `npm run openapi:export -w api`. Le fichier `openapi` à la racine contient la spécification exportée.

## Authentification et utilisateurs

Les routes métier exigent un jeton obtenu par `POST /api/v1/auth/login`. Les routes de session incluent `/auth/refresh`, `/auth/logout`, `/auth/me` et `/auth/change-password`. L'accès est contrôlé par rôles et permissions ; les comptes sont limités à leur branche. La gestion des comptes se fait sous `/api/v1/users` : lister, créer, consulter les rôles, attribuer un rôle et désactiver un compte.

## Clients et réservations

Le module `guests` gère les fiches clients. Le module `reservations` permet de rechercher et consulter les réservations, vérifier la disponibilité, créer et modifier une réservation, puis la confirmer, l'annuler, enregistrer l'arrivée, le départ ou une absence. Les dates de séjour utilisent `AAAA-MM-JJ`. Chaque chambre demandée utilise un `roomTypeId` et peut préciser un `roomId` ; la disponibilité et le montant sont recalculés par l'API.

## Chambres et ménage

Les types de chambres définissent capacité, équipements et tarif par nuit ; les chambres physiques sont associées à un type, un pavillon et un étage. `/rooms/availability` calcule les disponibilités sur une période. Le module `housekeeping` permet d'assigner, modifier, démarrer, terminer et annuler les tâches de ménage, ainsi que de filtrer les tâches par pavillon et étage.

## Salles et événements

Le module `events` gère les espaces réservables, la vérification de disponibilité, les réservations de salle, leur modification et leur annulation. Les événements sont facturés selon leurs données de réservation.

## Maintenance

Le module `maintenance` gère les demandes liées à une chambre, un espace ou un équipement, les interventions, les techniciens, les coûts, les équipements et les statistiques. Les demandes et interventions suivent leurs statuts métier, et les accès sont limités par branche.

Maintenance preventive : les equipements actifs avec une echeance et un intervalle sont traites automatiquement toutes les 15 minutes. POST /maintenance/preventive/generate permet aussi de lancer la generation manuellement pour une branche. Chaque echeance ne genere qu une intervention planifiee ; l echeance suivante est avancee et le technicien peut etre affecte dans le module Maintenance.

## Messagerie interne

Le module `chat` permet de créer des conversations directes ou des groupes, de
lister les conversations auxquelles l'utilisateur connecté participe et de
consulter ou envoyer des messages. Les comptes limités à une branche ne peuvent
ouvrir une conversation qu'avec des comptes de cette branche (ou un compte
multi-branches). Toutes les routes exigent la permission `chat:use`.

| Méthode et route | Action |
| --- | --- |
| `GET /chat/channels?limit=50&offset=0` | Lister les conversations par activité récente |
| `POST /chat/channels` | Créer une conversation directe ou un groupe |
| `GET /chat/channels/:channelId/messages?limit=50&offset=0` | Consulter les messages d'une conversation |
| `POST /chat/channels/:channelId/messages` | Envoyer un message |

Exemple pour une conversation directe :

```json
{
  "type": "DIRECT",
  "participantIds": [2]
}
```

Exemple pour un groupe :

```json
{
  "type": "GROUP",
  "name": "Équipe de nuit",
  "participantIds": [2, 5]
}
```

Les messages sont actuellement consultés par API REST ; le modèle ne gère pas
encore les accusés de lecture ni les notifications en temps réel.

## Restaurant, bar et commandes POS

Le module `pos` gère les points de vente, menus, commandes, cuisine et service. Une commande peut être liée à une réservation. Après service, `POST /invoices/from-pos-order/:orderId` crée sa facture : si une facture de séjour est encore en brouillon, les articles POS y sont ajoutés et son total est recalculé. Plusieurs commandes peuvent alimenter ce brouillon. Après son émission, les commandes suivantes gardent une facture POS distincte liée à la réservation.

Recettes POS : GET /pos/items/:id/recipe consulte une recette, POST /pos/items/:id/recipe ajoute un ingredient, et PATCH /pos/items/:id/recipe/:ingredientId ajuste ou desactive une ligne. Les quantites sont des unites entieres par article vendu. Au service, l API deduit automatiquement ces quantites du stock. Si le stock est insuffisant, le service est bloque et la commande reste en preparation.

## Produits et gestion du stock

Le stock courant est calculé à partir de l'historique des mouvements ; aucune
quantité n'est modifiable directement sur un produit. Les mouvements positifs
sont les réceptions et retours, les ventes retirent la quantité indiquée, et
un ajustement accepte une quantité signée. Une sortie qui ferait passer le
stock sous zéro est refusée. Le stock initial d'un produit peut être saisi lors
de sa création.

| Méthode et route                       | Action                                                        |
| -------------------------------------- | ------------------------------------------------------------- |
| `GET /stock/categories`                | Lister les catégories d'articles                              |
| `POST /stock/categories`               | Créer une catégorie (`boutique:manage`)                       |
| `GET /stock/products`                  | Lister/rechercher les produits et quantités (`stock:read`)    |
| `GET /stock/products/:id`              | Consulter un article et ses 50 derniers mouvements            |
| `POST /stock/products`                 | Créer un produit et éventuellement son stock initial          |
| `PATCH /stock/products/:id`            | Modifier les informations d'un produit                        |
| `GET /stock/products/:id/movements`    | Consulter l'historique des mouvements                         |
| `POST /stock/products/:id/movements`   | Enregistrer une réception, vente, retour ou ajustement         |
| `GET /purchasing/suppliers`             | Lister les fournisseurs de la branche                         |
| `POST /purchasing/suppliers`            | Créer un fournisseur                                          |
| `GET /purchasing/orders`                | Lister les bons de commande                                    |
| `POST /purchasing/orders`               | Créer un brouillon de bon de commande                         |
| `GET /purchasing/orders/:id`            | Consulter un bon de commande et ses réceptions                |
| `POST /purchasing/orders/:id/issue`     | Émettre le bon de commande                                     |
| `POST /purchasing/orders/:id/receive`   | Enregistrer une réception complète ou partielle               |
| `POST /purchasing/orders/:id/cancel`    | Annuler avant toute réception                                  |
| `GET /purchasing/orders/:id/pdf`        | Télécharger le bon de commande en PDF A4                      |

Exemple de mouvement d'entrée :

```json
{
  "type": "RECEIPT",
  "quantity": 10,
  "unitCost": 2500,
  "note": "Réapprovisionnement"
}
```

Pour `ADJUSTMENT`, `quantity` peut être positive ou négative ; pour `RECEIPT`,
`RETURN` et `SALE`, elle doit être positive (l'API signe automatiquement les
ventes en sortie). Les articles uniques sont limités à une unité en stock. La
création des produits nécessite `boutique:manage`, la lecture `stock:read` et
les mouvements `stock:manage`. Toutes les écritures sont auditées. Les ventes
boutique déduisent automatiquement le stock.

Les filtres de `GET /stock/products` comprennent `branchId`, `categoryId`,
`search`, `lowStock`, `limit` et `offset`.

## Ventes de la boutique

Les ventes boutique utilisent les produits du stock et réutilisent les
commandes POS, les factures et les paiements. Une vente vérifie les quantités
disponibles, fige les prix de vente, crée une commande servie et enregistre une
sortie de stock par ligne dans la même transaction. Une réservation en cours
peut être associée pour rattacher la facture au séjour.

| Méthode et route         | Action                                      |
| ------------------------ | ------------------------------------------- |
| `GET /boutique/outlets`  | Lister les boutiques accessibles           |
| `POST /boutique/outlets` | Créer un point de vente boutique           |
| `GET /boutique/sales`    | Lister les ventes                           |
| `POST /boutique/sales`   | Enregistrer une vente et déduire le stock   |
| `GET /boutique/sales/:id`| Consulter une vente et sa facture associée |
| `GET /boutique/sales/:id/returns` | Lister les retours de la vente          |
| `POST /boutique/sales/:id/returns`| Retourner des articles et enregistrer le remboursement |

Exemple de vente :

```json
{
  "outletId": 1,
  "items": [{ "productId": 1, "quantity": 2 }]
}
```

La permission `boutique:sell` permet de consulter les boutiques et d'enregistrer
des ventes ; `boutique:manage` permet de créer un point de vente. Après la vente,
créer la facture avec `POST /invoices/from-pos-order/:orderId`, puis l'émettre
et enregistrer le paiement comme pour le POS restaurant/bar.

Un retour exige une facture boutique au statut `PAID`. L'API calcule le montant
à rembourser depuis les prix figés de la vente ; les quantités cumulées ne
peuvent pas dépasser les quantités vendues, et le cumul remboursé ne peut pas
dépasser les paiements reçus. Le mouvement `RETURN` remet les articles en stock
et reste lié à la ligne du retour. Aucun remboursement n'est déclenché auprès
d'un prestataire bancaire : l'API enregistre le remboursement déjà effectué.

Exemple de retour avec remboursement en espèces :

```json
{
  "reason": "Article retourné par le client",
  "refundMethod": "CASH",
  "items": [{ "orderItemId": 1, "quantity": 1 }]
}
```

Pour `MOBILE_MONEY`, renseigner aussi `refundProvider` et `refundReference` ;
pour `CHEQUE`, la référence du chèque est obligatoire. `orderItemId` est l'ID de
la ligne renvoyée par `GET /boutique/sales/:id`.

## Pointage des présences

Les employés peuvent pointer leur arrivée et leur départ. Chaque utilisateur
consulte uniquement ses propres pointages ; les comptes avec `attendance:manage`
peuvent consulter les présences de leur branche ou filtrer par branche,
employé et période. Quand la branche a des coordonnées GPS configurées, l'API
calcule si le pointage d'arrivée se trouve dans le rayon autorisé et conserve
le résultat avec les coordonnées reçues.

| Méthode et route              | Action                                      |
| ----------------------------- | ------------------------------------------- |
| `POST /attendance/clock-in`   | Pointer une arrivée                        |
| `POST /attendance/clock-out`  | Clôturer le pointage ouvert                |
| `GET /attendance/open`        | Consulter son pointage ouvert               |
| `GET /attendance/me`          | Lister ses pointages avec dates/pagination |
| `GET /attendance`             | Lister les pointages (`attendance:manage`) |

Exemple de pointage avec position GPS :

```json
{
  "branchId": 1,
  "latitude": 5.3453,
  "longitude": -4.0244
}
```

`branchId` est requis pour un compte multi-branches. `latitude` et `longitude`
doivent être fournis ensemble et restent facultatifs. Le contrôle géographique
est journalisé comme résultat ; il ne bloque pas un pointage hors rayon. Les
écritures sont enregistrées dans `AuditLog`.

## Factures et paiements

Une facture est créée depuis une réservation et commence en brouillon. Après
vérification, l’émettre pour permettre l’enregistrement des paiements. Les montants
de la facture reprennent les tarifs des chambres enregistrés dans la réservation.

| Méthode et route              | Action                                                                    |
| ----------------------------- | ------------------------------------------------------------------------- |
| `GET /invoices`               | Lister les factures                                                       |
| `GET /invoices/:id`           | Consulter une facture, ses lignes et ses paiements                        |
| `POST /invoices`              | Créer un brouillon à partir d’une réservation (`{ "reservationId": 12 }`) |
| `POST /invoices/:id/issue`    | Émettre une facture brouillon                                             |
| `POST /invoices/:id/void`     | Annuler une facture sans paiement                                         |
| `GET /payments/methods`       | Obtenir les moyens et fournisseurs acceptés                               |
| `GET /payments`               | Parcourir l’historique des paiements                                      |
| `POST /invoices/:id/payments` | Enregistrer un paiement total ou partiel                                  |

Moyens disponibles : espèces (`CASH`), Visa (`VISA`), chèque (`CHEQUE`), mobile
money (`MOBILE_MONEY` avec fournisseur `WAVE`, `ORANGE_MONEY`, `MTN_MONEY`,
`MOOV_MONEY` ou `OTHER`), ainsi que les anciennes catégories `CARD` et
`BANK_TRANSFER`. Les chèques et paiements mobile money exigent une référence.
L’API enregistre un paiement déjà reçu ; elle ne déclenche pas directement un
paiement auprès de Visa, Wave ou Orange Money. Les versements partiels mettent la
facture à `PARTIALLY_PAID`, puis à `PAID` lorsque le solde est réglé. Le montant
enregistré ne peut pas dépasser le solde.

Exemple d’enregistrement d’un paiement Wave :

```json
{
  "method": "MOBILE_MONEY",
  "provider": "WAVE",
  "amount": 25000,
  "reference": "WAVE-TXN-123456"
}
```

## Réservation en ligne

Les clients peuvent consulter les disponibilités sans compte puis déposer une
demande de réservation. La demande crée une réservation `PENDING` avec la source
`ONLINE` ; une confirmation et un rappel sont placés dans la file de notifications
si les coordonnées du client sont fournies.

| Méthode et route                      | Action                                    |
| ------------------------------------- | ----------------------------------------- |
| `GET /public/booking/availability`    | Consulter les types et chambres disponibles |
| `POST /public/booking/reservations`   | Déposer une demande de réservation       |

Exemple de disponibilité :
`GET /public/booking/availability?branchId=1&checkInDate=2026-12-18&checkOutDate=2026-12-21`.

Exemple de demande :

```json
{
  "branchId": 1,
  "checkInDate": "2026-12-18",
  "checkOutDate": "2026-12-21",
  "adults": 2,
  "children": 0,
  "guest": {
    "firstName": "Aïcha",
    "lastName": "Kouassi",
    "email": "aicha@example.com",
    "phone": "+225 07 00 00 00 00"
  },
  "rooms": [{ "roomTypeId": 1 }]
}
```

La demande est limitée à 5 créations par minute et par adresse IP. Le paiement
en ligne attend le choix du prestataire et la configuration de ses identifiants.

## Notifications

La confirmation d'une demande, sa confirmation par la réception et son
annulation créent des envois e-mail et WhatsApp dans l'outbox. Un rappel est
mis en file environ 24 heures avant l'arrivée. L'worker envoie les messages,
réessaie jusqu'à cinq fois avec délais croissants, puis marque l'envoi `FAILED`.

| Méthode et route           | Action                                      |
| -------------------------- | ------------------------------------------- |
| `GET /notifications`      | Filtrer la file par canal ou statut         |
| `GET /notifications/:id`  | Consulter une notification et son erreur    |
| `POST /notifications/:id/retry` | Relancer un envoi en échec            |

Ces routes exigent `notification:manage`. Configurez `SMTP_HOST`, `SMTP_PORT`,
`SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` et `SMTP_FROM` pour l'e-mail. Pour
WhatsApp Cloud API, configurez `WHATSAPP_ACCESS_TOKEN`,
`WHATSAPP_PHONE_NUMBER_ID` et `WHATSAPP_API_VERSION`. Un nom de modèle approuvé
peut être défini avec `WHATSAPP_TEMPLATE_NAME` et `WHATSAPP_TEMPLATE_LANGUAGE` ;
le modèle doit contenir un paramètre de corps pour le texte du message. Sans
transport configuré, les envois restent `PENDING` dans la file.

## Documents PDF

Les factures sont générées au format A4, les tickets de vente en largeur
thermique de 80 mm, et les bons de commande au format A4. Les documents sont
générés à la demande depuis les données enregistrées.

| Méthode et route                         | Document                                  |
| ---------------------------------------- | ----------------------------------------- |
| `GET /invoices/:id/pdf`                  | Facture A4                                |
| `GET /pos/orders/:id/receipt.pdf`        | Ticket de vente thermique                 |
| `GET /purchasing/orders/:id/pdf`         | Bon de commande fournisseur A4            |

Les commandes fournisseurs suivent les statuts `DRAFT`, `ISSUED`,
`PARTIALLY_RECEIVED`, `RECEIVED` et `CANCELLED`. La réception, même partielle,
crée des mouvements d'entrée de stock associés au bon de commande.

## Sans Docker (MySQL local / Workbench)

Créer une base `hotel_pavillon`, puis adapter `DATABASE_URL` dans `apps/api/.env`.
Le compte MySQL utilisé doit pouvoir **créer des bases** : Prisma Migrate s'en sert pour
une base temporaire (« shadow database ») en développement.

## Commandes utiles

| Commande                             | Rôle                                                                             |
| ------------------------------------ | -------------------------------------------------------------------------------- |
| `npm run dev:api`                    | API en mode développement (rechargement automatique)                             |
| `npm run test:api`                   | Tests unitaires                                                                  |
| `npm run lint:api`                   | Vérification du style et des erreurs                                             |
| `npm run build:api`                  | Compilation de production                                                        |
| `npm run db:migrate -- --name <nom>` | Nouvelle migration après modification du schéma                                  |
| `npm run db:seed`                    | Remplir la base avec les données de départ de l'hôtel (relançable sans doublons) |
| `npm run db:studio`                  | Explorer les données dans le navigateur                                          |

## Structure

```
apps/api/
  prisma/schema.prisma   # modèle de données (source de vérité)
  src/config/            # validation des variables d'environnement
  src/prisma/            # accès base de données (PrismaService)
  src/health/            # route de supervision
  src/<module>/          # un dossier par domaine métier (à venir)
docker/mysql/init.sql    # droits MySQL de développement
.github/workflows/ci.yml # contrôle automatique à chaque push
```

## Règles de travail

- **Aucun secret dans Git** : seuls les fichiers `.env.example` sont versionnés.
- **Tout changement de base passe par une migration** (jamais de modification manuelle des tables).
- **Commits** au format « Conventional Commits » : `feat: ...`, `fix: ...`, `docs: ...`, `chore: ...`.
- Une branche par fonctionnalité, fusionnée après passage de la CI (lint, build, tests).
- Chaque règle métier importante (ex. empêcher la double réservation) a ses tests.

Pour installer le projet, configurer les fichiers locaux, créer une branche et proposer une pull request, consultez le [guide de contribution](CONTRIBUTING.md).
