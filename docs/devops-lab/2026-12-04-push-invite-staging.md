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
Staging : en préparation ; preuves et commandes de publication à compléter après exécution.
Second blocage CI 47375161158 : deux CVE OpenSSL élevées sur trois paquets (six occurrences), version 3.5.9-1~deb13u1, correctif 3.5.10-1~deb13u1. Rapport téléchargé par `gh run download 47375161158 -p 'security-reports-*' -D .security-check` depuis la racine du worktree. La couche apt était réutilisable depuis le précédent cache-buster de novembre : APT_REFRESH passe à 2026-12-04-openssl et le Dockerfile vérifie explicitement la version des trois paquets après upgrade. La nouvelle CI doit confirmer le correctif dans l'image finale ; aucun seuil de sécurité contourné.
Production : aucun déploiement autorisé pour cette version.
Retour arrière staging : workflow cd avec environment=staging et SHA 98e125935a123a762c2868910f83292c43f623f3.
Lab : installer les dépendances du service dans une copie isolée, lancer le test puis la CI ; déployer uniquement sur un environnement de test. Aucun push réel nécessaire pour tester l'interface : utiliser les doublures de permission et d'API.
