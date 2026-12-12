# Recherche et calendrier : validation staging

- Symptôme : CI 47250133387, test authAttemptModel : une requête attendue, deux reçues.
- Cause établie : registerFailure déclenche un nettoyage avec une probabilité de 1 %. Le test ne contrôlait pas Math.random ; la logique applicative reste inchangée.
- Correctif : fixer l'aléatoire dans le test et couvrir séparément le nettoyage.
- Vérification locale : huit tests authAttemptModel réussis. PR : https://github.com/anicethermannzie/OnzScore/pull/100.

Commandes exécutées depuis la racine du worktree `.worktrees/team-schedule` :
```powershell
gh run view 47250133387 --log-failed
```
Depuis `backend/auth-service` :
```powershell
node ../match-service/node_modules/jest/bin/jest.js --runInBand --forceExit tests/authAttemptModel.test.js
```
Le Jest partagé est une adaptation locale ; dans un lab, installer les dépendances du service puis lancer `npm test -- --runInBand tests/authAttemptModel.test.js`.

Staging : en préparation. Production : non autorisée pour cette version.
Les commandes de publication et les preuves seront ajoutées après exécution.
Retour arrière : relancer le workflow cd en staging avec le dernier SHA validé ad8ed6d55b5fd72e272de17350a66716ff788363.
Pour reproduire sans production : branche isolée, test ci-dessus, CI puis workflow cd avec environment=staging uniquement.
