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

Commit, PR et exécutions de staging : à compléter après publication. Les commandes
exactes et les preuves seront ajoutées avant remise pour validation.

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
