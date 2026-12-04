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

Publication exécutée depuis la racine du worktree :
```powershell
git add backend/auth-service/tests/authAttemptModel.test.js docs/devops-lab/2026-12-03-team-schedule-staging.md docs/runbooks/2026-12-03-team-schedule-staging.md
git commit -m "test(auth): make lockout housekeeping checks deterministic"
git push origin feature/team-week-schedule
gh run view 47253770237 --json status,conclusion
gh workflow run cd.yml --repo anicethermannzie/OnzScore --ref feature/team-week-schedule -f environment=staging -f sha=98e125935a123a762c2868910f83292c43f623f3
gh run view 47254812185 --json status,conclusion
```
Ces commandes publient le correctif, confirment la CI puis déploient uniquement staging.
Vérifications SSH réellement exécutées (hôte du serveur remplacé par un placeholder) :
```powershell
ssh deploy@<serveur> "readlink -f /opt/onzscore/staging/current; curl -fsS http://127.0.0.1:8081/health; curl -fsS 'http://127.0.0.1:8081/api/teams/search?q=Arsenal'; docker ps --filter name=onzscore-staging --format '{{.Names}} {{.Status}}'"
ssh deploy@<serveur> "curl -fsS 'http://127.0.0.1:8081/api/teams/42/summary'; curl -s -o /dev/null -w '\nTEAM_PAGE_HTTP=%{http_code}\n' http://127.0.0.1:8081/teams/42; readlink -f /opt/onzscore/production/current"
```
Résultats : CI et CD réussis ; staging sert 98e12593 ; huit conteneurs sains ; page équipe HTTP 200. Arsenal est trouvé sans match du jour ; sa fiche contient les rencontres des 6 et 9 décembre et exclut celle du 13, hors sept jours.
Staging : https://staging.onzscore.com (accès Cloudflare protégé). Validation humaine attendue.
Production : propriétaire satisfait du staging et accord explicite reçu le 4 décembre UTC. Promotion exécutée sans merge :
```powershell
gh workflow run cd.yml --repo anicethermannzie/OnzScore --ref feature/team-week-schedule -f environment=production -f sha=98e125935a123a762c2868910f83292c43f623f3
gh run view 47259605017 --json status,conclusion
ssh deploy@<serveur> "readlink -f /opt/onzscore/production/current; curl -fsS http://127.0.0.1:8080/health; curl -fsS 'http://127.0.0.1:8080/api/teams/search?q=Arsenal'; curl -fsS 'http://127.0.0.1:8080/api/teams/42/summary'; curl -s -o /dev/null -w '\nTEAM_PAGE_HTTP=%{http_code}\n' http://127.0.0.1:8080/teams/42; docker ps --filter name=onzscore-production --format '{{.Names}} {{.Status}}'"
curl.exe -s -o NUL -w "PUBLIC_HTTP=%{http_code}\n" https://onzscore.com/teams/42
```
CD 47259605017 réussi ; production sert le même SHA 98e12593 que staging. Huit conteneurs sains, santé gateway OK, fiche équipe HTTP 200. Arsenal retrouvé sans match du jour et programme des 6 et 9 décembre présent.
Retour arrière production si nécessaire : même workflow, environment=production et SHA ad8ed6d55b5fd72e272de17350a66716ff788363 (non exécuté).
Retour arrière : relancer le workflow cd en staging avec le dernier SHA validé ad8ed6d55b5fd72e272de17350a66716ff788363.
Pour reproduire sans production : branche isolée, test ci-dessus, CI puis workflow cd avec environment=staging uniquement.
