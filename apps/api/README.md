# API du Boutique Hotel Pavillon

Cette application est le backend du projet. Elle utilise NestJS, Prisma et MySQL.
Le schéma de données est défini dans `prisma/schema.prisma` et les migrations
existantes sont conservées dans `prisma/migrations/`.

## Démarrage depuis la racine du dépôt

Suivre les étapes du [README principal](../../README.md). Les commandes principales
sont :

```bash
npm install
npm run db:up
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev:api
```

L’API écoute par défaut sur `http://localhost:3001` et utilise le préfixe `/api/v1`.
La route de supervision est `/api/v1/health` et la documentation Swagger est
disponible sur `/docs` en dehors de la production.

## Vérifications

Depuis la racine du dépôt :

```bash
npm run lint:api
npm run build:api
npm run test:api
npm run db:validate
```

## Organisation

- `src/auth/` : connexion, renouvellement et révocation des sessions, rôles et permissions.
- `src/config/` : validation des variables d’environnement au démarrage.
- `src/health/` : vérification de l’API et de la connexion à MySQL.
- `src/prisma/` : client Prisma partagé par les modules.
- `src/rooms/` : gestion des types, tarifs de base et chambres physiques.
- `src/billing/` : création et émission de factures, moyens et enregistrement des paiements.
- `prisma/schema.prisma` : modèle de données.
- `prisma/migrations/` : historique des changements de base.
- `prisma/seed.ts` et `prisma/seed-data.ts` : données initiales de l’hôtel.

`src/users/` gère la liste des comptes, la création, l’attribution d’un rôle et la
désactivation. La création et le changement de rôle demandent `user:manage` et
`role:manage` ; les autres opérations demandent `user:manage`. Le compte créé reçoit
un mot de passe initial défini par l’administrateur, stocké uniquement sous forme
hachée. Les routes et les exemples sont détaillés dans le
[README principal](../../README.md#gestion-des-utilisateurs).

Les autres domaines prévus dans Prisma mais qui n’ont pas encore de module API sont
également présentés dans le README principal du projet.

Les factures reprennent les montants des chambres de la réservation et sont émises
avant la saisie d’un paiement. La saisie met à jour automatiquement le solde et le
statut de la facture. Elle n’appelle pas de prestataire de paiement ; les paiements
Visa et mobile money sont enregistrés après leur réalisation externe. Les routes et
les moyens disponibles sont listés dans la partie « Factures et paiements » du
README principal.
