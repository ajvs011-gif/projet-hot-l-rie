# Contribuer au projet Hotel Pavillon

Merci de contribuer au projet. Le dépôt appartient à son propriétaire ; les changements proposés sont relus avant d'être intégrés à `main`.

## 1. Préparer son ordinateur

Installez :

- Git ;
- Node.js 22 (la version attendue est indiquée dans `.nvmrc`) ;
- Docker Desktop, pour lancer la base MySQL de développement.

## 2. Récupérer le projet

Dans un terminal, exécutez :

```bash
git clone https://github.com/ajvs011-gif/projet-hot-l-rie.git
cd projet-hot-l-rie
```

Sur Windows, ces commandes fonctionnent dans PowerShell, Git Bash ou le terminal intégré de VS Code.

## 3. Configurer les fichiers locaux

À la racine du dépôt, copiez les modèles d'environnement :

```powershell
Copy-Item .env.example .env
Copy-Item apps/api/.env.example apps/api/.env
```

Le fichier racine configure la base lancée par Docker. Le fichier `apps/api/.env` configure l'API. Ouvrez `apps/api/.env` et remplacez `JWT_ACCESS_SECRET` par une clé locale d'au moins 32 caractères. Vous pouvez en générer une avec :

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Les fichiers `.env` sont ignorés par Git. Gardez-les sur votre ordinateur : ne les ajoutez jamais à un commit et ne copiez pas leur contenu dans une issue ou une pull request. Les fichiers `.env.example` sont des modèles partageables ; n'y mettez aucun vrai mot de passe, jeton ou clé secrète.

## 4. Installer et démarrer l'application

Depuis la racine du dépôt :

```bash
npm ci
npm run db:up
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev:api
```

`npm run db:seed` ajoute les données de départ de développement. L'API écoute sur `http://localhost:3001`, avec le préfixe `/api/v1`. Vérifiez `http://localhost:3001/api/v1/health` et ouvrez Swagger sur `http://localhost:3001/docs`.

Pour arrêter le serveur, utilisez `Ctrl+C`. Pour arrêter le conteneur MySQL sans supprimer son volume de données :

```bash
npm run db:down
```

## 5. Créer une branche et faire un changement

Partez de la version la plus récente de `main`, puis créez une branche dédiée :

```bash
git switch main
git pull origin main
git switch -c feat/description-courte
```

Utilisez un préfixe qui décrit le changement, par exemple `feat/`, `fix/` ou `docs/`. Gardez chaque branche concentrée sur un sujet.

Si le changement modifie la base de données, modifiez le schéma Prisma et créez une migration avec :

```bash
npm run db:migrate -- --name nom_de_la_migration
```

Ne modifiez pas directement la base partagée et ne réécrivez pas une migration déjà publiée. Les migrations permettent à chaque développeur de mettre sa base locale à jour.

## 6. Vérifier et enregistrer le changement

Avant de proposer le changement, exécutez les vérifications adaptées :

```bash
npm run db:validate
npm run lint:api
npm run build:api
npm run test:api
```

La CI GitHub exécute ces vérifications lors d'une pull request. Pour enregistrer le travail, utilisez un message de commit court au format Conventional Commits, par exemple :

```bash
git add chemin/du/fichier
git commit -m "feat: ajouter le rapport des arrivées"
git push -u origin feat/description-courte
```

N'ajoutez pas tout le dépôt avec `git add .` sans vérifier les fichiers sélectionnés. Contrôlez notamment qu'aucun `.env` ou autre secret ne sera inclus :

```bash
git status --short
git diff --cached --name-only
```

## 7. Ouvrir une pull request

Sur GitHub, ouvrez le dépôt, puis choisissez **Compare & pull request** pour votre branche. La branche de destination doit être `main`.

Dans la description, indiquez :

- ce qui a changé et pourquoi ;
- comment vous l'avez vérifié ;
- les éventuelles migrations ou changements de configuration nécessaires.

Attendez que les contrôles CI passent et répondez aux commentaires de revue. Le propriétaire du dépôt décide de la fusion dans `main`. Ne poussez pas directement sur `main`.

## Aide

Si l'installation échoue, ouvrez une issue GitHub en indiquant les étapes exécutées et le message d'erreur. Retirez auparavant les mots de passe, jetons, clés et données personnelles des journaux copiés.
