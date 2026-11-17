# Réduction des appels API — exercice DevOps, 14 novembre 2026

## Problème et cause

Le cache par route ne mutualisait pas toutes les lectures du fournisseur : le
momentum pouvait relire les événements déjà demandés par une autre route. Des
calculs de prédictions identiques pouvaient aussi démarrer simultanément. Le
polling continuait dans les onglets masqués. Enfin, staging exécutait les tâches
live et calendrier même sans visiteur.

L'audit précédent estimait ces deux tâches à 576–3 168 appels/jour/instance selon
l'activité live, sans compter la recherche, les visiteurs et les autres tâches.
Ce ne sont pas des mesures du compte fournisseur.

## Solution

- `providerCache.js` : clés normalisées et cache Redis des données API-Football,
  partagés par les routes et les tâches. Les consommateurs simultanés d'une même
  requête rejoignent un seul appel dans le processus. Chaque résultat est copié
  pour éviter les mutations entre contrôleurs. Les erreurs ne sont pas conservées.
- Durées à la source : événements 15 s, statistiques live 30 s,
  calendrier 60 s, composition/calendrier de saison 5 min, statistiques
  équipe/classements/métadonnées 1 h, confrontations 24 h. Les caches HTTP existants
  restent présents : leurs durées peuvent se cumuler avec celles de la source.
  Scores live, fiche match et cotes ne reçoivent aucun cache temporel supplémentaire :
  seule leur requête en cours est partagée. Le cache HTTP live événements/momentum
  passe à 15 s pour compenser les 15 s éventuelles à la source, sans dépasser
  l'ancienne fenêtre de 30 s sur ces données.
  Les entrées live ont aussi une clé distincte : une réponse pré-match conservée
  longtemps ne doit pas masquer les événements lorsque le match commence.
- `prediction_service.py` : partage des calculs concurrents par type et match.
  Une déconnexion d'un navigateur n'annule pas le calcul utilisé par un autre.
- `visiblePolling.ts` : aucun nouveau poll masqué, reprise immédiate à l'affichage,
  pas de chevauchement des requêtes lentes. Appliqué à la liste live, au momentum
  et aux événements. Le paramètre `live` est transmis pour les événements.
- Le match gratuit n'est plus chargé en consultant un jour différent d'aujourd'hui.
- Le bundle **staging uniquement** reçoit deux tâches désactivées et `APP_ENV=staging`.
  Le calendrier et le live restent consultables à la demande ; l'index de recherche
  reste actif. Les valeurs par défaut de production restent inchangées.
- Un résumé `API-Football usage` par minute expose `hits`, `shared`, `outbound`,
  `errors` par endpoint et environnement, sans clé ni paramètres de requête.

Limites : fusion des requêtes en cours par processus ; Redis partage le cache entre
processus. Ce n'est pas un verrou distribué ni un plafond quotidien partagé. Le
budget quotidien sera à fixer après observation du forfait et des compteurs.

## Preuves de validation locale

- 20 consommateurs concurrents → **1 appel fournisseur simulé** ; lecture chaude
  suivante → **0 appel supplémentaire**. Rafraîchissement des événements après 15 s.
- Erreurs non cachées, reprise après panne Redis, séparation des dates/fuseaux et
  isolation des objets retournés testées.
- 20 demandes de prédiction identiques → un calcul ; annulation d'un consommateur
  sans annuler celui des autres ; échec suivi d'une nouvelle tentative testés.
- Mobile simulé : polling visible, **0 poll pendant cinq minutes masquées**, reprise
  immédiate au retour. Les appels externes sont simulés, donc aucun quota fournisseur.
- 129 tests match-service, 322 frontend, 260 Python réussis (16 Python ignorés).
  ESLint, TypeScript, ruff, build Next et deux tests de configuration staging réussis.

## Commandes exécutées

PowerShell, dossier de travail :
`C:\Users\Anicet\Documents\betaction\.hotfix-match-loading`.

```powershell
git fetch origin main develop
git switch -c perf/reduce-provider-api-usage origin/main
```

Créer une branche isolée à partir de la production. Les modifications locales
de l'autre workspace sont conservées.

Depuis `backend/match-service` :

```powershell
npm.cmd test -- --runInBand
npm.cmd run lint
```

Depuis `frontend` :

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
```

Depuis `backend/prediction-service` :

```powershell
.venv/Scripts/python.exe -m pytest tests/ -q
.venv/Scripts/ruff.exe check src/services/prediction_service.py tests/test_prediction_sharing.py
```

Depuis la racine du worktree :

```powershell
py -3.11 -m unittest discover -s ops/deploy/tests -v
git diff --check
```

Les deux tests de configuration garantissent que seuls les deux interrupteurs de
tâches et l'étiquette d'environnement changent dans l'artefact staging. Un fichier
inattendu fait échouer la préparation plutôt que publier silencieusement une
mauvaise configuration. La CI exécute aussi ces tests.

## Publication — suivi

La branche staging doit inclure les correctifs déjà en production (prédictions,
logo, sessions) pour garder la même base fonctionnelle. Cible d'intégration :
`develop`, qui ne déclenche que staging. **Aucune fusion dans main ni publication
production avant validation explicite du propriétaire sur staging.**

Commit de travail : `d3ea99540900042fbe0ffa736525f2a96cf976b6`.
PR [83](https://github.com/anicethermannzie/OnzScore/pull/83), fusionnée dans
`develop` en `21da015d8b123682e603ecb261cdeea83ec46af9`.
CI staging : [43579529095](https://github.com/anicethermannzie/OnzScore/actions/runs/43579529095).
La branche de production est restée à `5db179a3be7b8070b614215930d793058791bd50`.

Commandes exécutées pour publier les fichiers sélectionnés et déclencher staging :

```powershell
git commit -m "perf: reduce duplicate provider calls and idle staging traffic"
git push -u origin perf/reduce-provider-api-usage
gh pr create --repo anicethermannzie/OnzScore --base develop --head perf/reduce-provider-api-usage --title "perf: reduce API usage and align staging with production fixes" --body-file C:/Users/Anicet/Documents/betaction/.api-efficiency-pr.md
gh pr merge 83 --repo anicethermannzie/OnzScore --merge --admin --match-head-commit d3ea99540900042fbe0ffa736525f2a96cf976b6
gh run view 43579529095 --repo anicethermannzie/OnzScore --json status,conclusion,jobs
```

L'option `--admin` utilise ici l'accès propriétaire pour la branche de staging ;
elle ne dispense pas des tests ni de l'accord humain pour la production.
Les fichiers de la tâche ont été ajoutés explicitement avec `git add` ; les
fichiers générés et les autres modifications du workspace ont été exclus.

La CI du push sur `develop` déclenche le workflow `cd`. Sur le runner, avant
l'archive de staging, la commande exécutée est :

```bash
python3 ops/deploy/prepare_staging.py deploy/docker-compose.prod.yml
```

Le workflow construit/publie les images, envoie le bundle puis utilise la commande
SSH suivante (variables injectées par GitHub, valeurs secrètes non documentées) :

```bash
ssh -i ~/.ssh/deploy_key -o StrictHostKeyChecking=yes -o ServerAliveInterval=15 "deploy@${HOST}" "deploy ${ENV_NAME} ${SHA}" < bundle.tgz
```

Le serveur exécute son script de déploiement : Compose pull, démarrage avec attente
des healthchecks, test HTTP et bascule de release, ou retour à la précédente en cas
d'échec.

Résultat final : staging publié avec succès via
[43580301104](https://github.com/anicethermannzie/OnzScore/actions/runs/43580301104),
le 14 novembre 2026 à 09:29 UTC. Toutes les dépendances et tous les services sont
`Healthy`, test HTTP 200 réussi, fin de script `== OK ==`. La CI develop a réussi.
Les journaux confirment le SHA `21da015d8b123682e603ecb261cdeea83ec46af9` et :

```text
ENABLE_LIVE_POLLING=false ENABLE_TODAY_MATCHES_CRON=false APP_ENV=staging
```

URL de revue : https://staging.onzscore.com (connexion d'accès habituelle).
L'accès public sans cette connexion répond 302 ; la validation du parcours complet
sur ce domaine reste donc à faire par le propriétaire. Les parcours navigateur
automatisés ont été validés localement avec fournisseur simulé.

À vérifier : liste des matchs et prédictions, événements/momentum live, recherche
d'équipe, puis retour dans un onglet après l'avoir masqué. Les économies réelles
de quota sont à mesurer via les résumés et le tableau de bord du fournisseur.

Lors de la remise staging, la production était toujours à
`5db179a3be7b8070b614215930d793058791bd50`. Le document local a été complété après
staging ; ses dernières preuves ne déclenchent pas une nouvelle release.

### Promotion en production après accord

Le propriétaire a ensuite donné son accord explicite : **« Deploy »**.
PR [84](https://github.com/anicethermannzie/OnzScore/pull/84), fusionnée en
`35eaac29b5f518eb420db1b53e6dd79ee0a11a95`.
Les arbres Git staging et production sont identiques :
`17afa680d72accb23ec296361392ef2789a7495f`.

Commandes exécutées après cet accord :

```powershell
gh pr create --repo anicethermannzie/OnzScore --base main --head develop --title "release: reduce API usage after staging approval" --body-file C:/Users/Anicet/Documents/betaction/.api-efficiency-release.md
gh pr merge 84 --repo anicethermannzie/OnzScore --merge --admin --match-head-commit 21da015d8b123682e603ecb261cdeea83ec46af9
gh run view 43581867259 --repo anicethermannzie/OnzScore --json status,conclusion,jobs
```

La fusion déclenche la CI production
[43581867259](https://github.com/anicethermannzie/OnzScore/actions/runs/43581867259),
puis automatiquement `cd`. La préparation spécifique de staging est ignorée pour
`environment=production` : les tâches live/calendrier conservent leurs paramètres.
Résultat : **production publiée et vérifiée**, via
[43582461927](https://github.com/anicethermannzie/OnzScore/actions/runs/43582461927),
le 14 novembre 2026 à 09:52 UTC. CI réussie, services sains, test HTTP 200 et
`== OK ==`. Aucun rollback nécessaire. Les journaux confirment
`ENV_NAME=production`, le SHA approuvé et l'absence d'application de la politique
réservée à staging.

Contrôles après publication : calendrier réel du 14 novembre en America/New_York
(31 rencontres, réponse 466 ms), puis une seule prédiction réelle pour le match
`1570024` (147 ms, identifiant correct, probabilités totalisant 1). Ce sont des
mesures ponctuelles, pas un benchmark comparatif. Aucun lot complet de prédictions
du jour n'a été demandé pour cette vérification.

Le test mobile des assets réellement publiés a aussi réussi avec API simulée :
polling visible, **zéro poll pendant cinq minutes masquées**, rafraîchissement au
retour. Il ne consomme pas le quota du fournisseur.

Commandes finales exécutées depuis le workspace principal :

```powershell
node .verify-api-efficiency-production.cjs
$env:TEST_BASE='https://onzscore.com'; node .test-api-efficiency.cjs
gh run view 43582461927 --repo anicethermannzie/OnzScore --json status,conclusion,jobs
```

Le premier script limite ses lectures réelles au calendrier et à une prédiction.
Le second utilise Playwright et intercepte les réponses API pour simuler la visibilité.
Les scripts de vérification sont dans le workspace principal ; les tests de
régression permanents sont versionnés avec le code du correctif.

Retour production à la version saine précédente, **commande non exécutée**, à
utiliser seulement si nécessaire et autorisée :

```powershell
gh workflow run cd.yml --repo anicethermannzie/OnzScore --ref develop -f environment=production -f sha=5db179a3be7b8070b614215930d793058791bd50
```

Les économies quotidiennes réelles restent à suivre dans les résumés de service
et le tableau de bord fournisseur ; aucun pourcentage de baisse en production
n'est déduit des seuls tests simulés.

## Refaire dans le lab

1. Utiliser un clone séparé, des clés fictives et les fournisseurs simulés des tests.
2. Exécuter les tests de cache et de partage, puis comparer le compteur de l'adaptateur
   avec un et vingt consommateurs. Il doit rester à un pour une même requête froide.
3. Avancer le temps au-delà du TTL : une nouvelle lecture doit provoquer un appel.
4. Exécuter les tests de visibilité : cinq minutes masquées ne doivent rien ajouter.
5. Tester `prepare_staging.prepare()` sur une copie du fichier Compose ; vérifier
   que la source de production conserve ses paramètres.

Sur un serveur de lab/staging disposant des droits Docker, commande proposée pour
observer les résumés, non exécutée localement contre le serveur :

```bash
docker logs --since 15m onzscore-staging-match-service-1 2>&1 | grep 'API-Football usage'
```

Additionner `outbound` pour suivre les tentatives vers le fournisseur ; ce compteur
ne remplace pas son relevé de quota (une panne réseau peut empêcher la réception).
`hits` et `shared` comptent des appels évités. Comparer des périodes et trafics similaires.

## Retour arrière

Le déploiement existant relance automatiquement la version précédente si ses tests
de santé échouent. Un retour manuel utilise le workflow `cd` avec l'environnement
`staging` et le SHA d'une release saine connue. Commande indicative, non exécutée :

```powershell
gh workflow run cd.yml --repo anicethermannzie/OnzScore --ref develop -f environment=staging -f sha=<SHA_SAIN_40_CARACTERES>
```

Ne pas lancer cette commande avec un placeholder. Un retour en production reste
soumis à l'accord du propriétaire.
