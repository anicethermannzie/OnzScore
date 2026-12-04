# Invitation aux alertes : validation staging

Symptôme : CI 47373952220, sessionValidationLoad dépasse cinq secondes sur le scénario de saturation.
Cause : le test utilise une expiration de 20 ms et attend setImmediate avec une horloge réelle. Un runner retardé peut expirer la première entrée avant son dispatch, puis laisser la requête simulée suivante sans résolution.
Correctif : horloge Jest contrôlée uniquement dans ce scénario ; assertions de saturation, expiration et absence de dispatch conservées. Aucun comportement applicatif modifié.

Commandes exécutées depuis la racine du worktree `.worktrees/push-welcome` :
```powershell
gh run view 47373952220 --log-failed
```
Depuis `backend/notification-service` (Jest local partagé ; adapter le chemin dans un lab) :
```powershell
node C:\Users\Anicet\Documents\betaction\backend\notification-service\node_modules\jest\bin\jest.js --runInBand --forceExit tests/sessionValidationLoad.test.js
```
Résultat : quatre tests réussis. L'invitation frontend avait déjà passé TypeScript, ESLint, 376 tests et les parcours navigateur FR/EN simulés.
PR : https://github.com/anicethermannzie/OnzScore/pull/101.
Staging : https://staging.onzscore.com ; version 0be4f0967ccfe65a1cf3a55ec5bb4ea4e3be2381. CI 47377135620 et PR Quality 47377135318 réussis, CD 47378974818 réussi. Huit conteneurs sains, gateway OK, page HTTP 200 et clé publique push HTTP 200. OpenSSL exécuté dans le conteneur : 3.5.10. Validation humaine attendue ; aucun push réel envoyé par ces vérifications.
Second blocage CI 47375161158 : deux CVE OpenSSL élevées sur trois paquets (six occurrences), version 3.5.9-1~deb13u1, correctif 3.5.10-1~deb13u1. Rapport téléchargé par `gh run download 47375161158 -p 'security-reports-*' -D .security-check` depuis la racine du worktree. La couche apt était réutilisable depuis le précédent cache-buster de novembre : APT_REFRESH passe à 2026-12-04-openssl et le Dockerfile vérifie explicitement la version des trois paquets après upgrade. La nouvelle CI doit confirmer le correctif dans l'image finale ; aucun seuil de sécurité contourné.
Production : accord explicite reçu après validation staging ; promotion réussie, CD 47382113758. Même SHA 0be4f096 que staging, huit conteneurs sains, gateway OK, page et API push HTTP 200, accès public HTTP 200, OpenSSL 3.5.10 confirmé. Aucun push de test envoyé aux utilisateurs.
Commandes de publication réellement exécutées depuis la racine du worktree (ajout des fichiers précis puis commits conventionnels) :
```powershell
git add backend/notification-service/tests/sessionValidationLoad.test.js docs/devops-lab/2026-12-04-push-invite-staging.md docs/runbooks/2026-12-04-push-invite-staging.md
git commit -m "test(notifications): control queue expiry clock in load test"
git push origin feature/push-welcome
git add backend/prediction-service/Dockerfile docs/devops-lab/2026-12-04-push-invite-staging.md
git commit -m "fix(security): refresh prediction runtime OpenSSL packages"
git push origin feature/push-welcome
gh run view 47377135620 --json status,conclusion
gh workflow run cd.yml --repo anicethermannzie/OnzScore --ref feature/push-welcome -f environment=staging -f sha=0be4f0967ccfe65a1cf3a55ec5bb4ea4e3be2381
gh run view 47378974818 --json status,conclusion
ssh deploy@<serveur> "readlink -f /opt/onzscore/staging/current; curl -fsS http://127.0.0.1:8081/health; curl -s -o /dev/null -w '\nPAGE_HTTP=%{http_code}\n' http://127.0.0.1:8081/; curl -s -o /dev/null -w 'PUSH_KEY_HTTP=%{http_code}\n' http://127.0.0.1:8081/api/notifications/push/public-key; docker ps --filter name=onzscore-staging --format '{{.Names}} {{.Status}}'; docker exec onzscore-staging-prediction-service-1 openssl version; readlink -f /opt/onzscore/production/current"
```
Les commits isolent les deux correctifs ; les commandes gh vérifient la CI puis déploient le SHA précis ; SSH vérifie la release, les routes et les paquets réellement exécutés.
Promotion exécutée depuis la même racine après accord :
```powershell
gh workflow run cd.yml --repo anicethermannzie/OnzScore --ref feature/push-welcome -f environment=production -f sha=0be4f0967ccfe65a1cf3a55ec5bb4ea4e3be2381
gh run view 47382113758 --json status,conclusion
ssh deploy@<serveur> "readlink -f /opt/onzscore/production/current; curl -fsS http://127.0.0.1:8080/health; curl -s -o /dev/null -w '\nPAGE_HTTP=%{http_code}\n' http://127.0.0.1:8080/; curl -s -o /dev/null -w 'PUSH_KEY_HTTP=%{http_code}\n' http://127.0.0.1:8080/api/notifications/push/public-key; docker ps --filter name=onzscore-production --format '{{.Names}} {{.Status}}'; docker exec onzscore-production-prediction-service-1 openssl version"
curl.exe -s -o NUL -w "PUBLIC_HTTP=%{http_code}\n" https://onzscore.com/
```
Retour arrière production : même workflow avec environment=production et SHA 98e125935a123a762c2868910f83292c43f623f3 (non exécuté ; réintroduirait l'ancienne version OpenSSL).
Retour arrière staging : workflow cd avec environment=staging et SHA 98e125935a123a762c2868910f83292c43f623f3.
Lab : installer les dépendances du service dans une copie isolée, lancer le test puis la CI ; déployer uniquement sur un environnement de test. Aucun push réel nécessaire pour tester l'interface : utiliser les doublures de permission et d'API.
