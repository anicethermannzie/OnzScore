# Interrupteur ACCOUNT_EMAIL_CODES_ENABLED : codes e-mail à la connexion (2026-11-16)

## 1. Symptôme
La PR #87 exige un code e-mail pour valider une adresse et pour tout nouvel appareil. SES n'est pas configuré en production : sans e-mail, personne ne pourrait se connecter depuis un nouvel appareil, et les nouveaux comptes resteraient bloqués. Il fallait pouvoir fusionner #87 sans imposer les codes.

## 2. Cause
Le contrôle est dans le code, sans condition : `login` répond `202` (code requis) dès que l'adresse n'est pas vérifiée ou que l'appareil est inconnu, et `register` envoie toujours un code. Rien ne permettait de le couper sans redéployer une autre version.

## 3. Diagnostic
- Les 8 tests HTTP sur vrai Postgres ont échoué après le changement : ils attendaient un `202` et un e-mail, or la valeur par défaut est maintenant « désactivé ». Le code se comportait comme voulu, c'est le test qui supposait l'ancien défaut.
- Choix : seul le mot exact `true` active (casse et espaces ignorés). `1`, `yes`, une faute de frappe valent `false` : un interrupteur qui protège d'un blocage ne doit jamais s'allumer par accident.

## 4. Correctif
1. `backend/auth-service/src/config/features.js` : `emailCodesEnabled()`, lue à chaque appel ; journal de démarrage `Account e-mail codes {enabled}`, avertissement si valeur douteuse, erreur si `true` sans `AWS_REGION`/`EMAIL_FROM` hors dev/test.
2. `authController.js` : à `false`, `register` répond `201` sans code et `login` ouvre la session avec le seul mot de passe (comportement d'avant).
3. `authRoutes.js` : à `false`, `verify-code` et `resend-code` répondent `404 {code:'email_codes_disabled'}`.
4. Frontend : `register` renvoie `'created'` quand le serveur n'envoie pas de code ; le hook connecte alors l'utilisateur et l'envoie sur `/welcome`.
5. `backend/auth-service/.env.example` documente la variable. **Défaut : `false`.** Reste actif dans les deux cas : limite de 2 sessions et liste des appareils.

## 5. Vérification
- Auth-service : 235 tests dont 4 nouveaux sur vrai Postgres (inscription et connexion sans code, appareil inconnu, routes `404`, bascule `false` puis `true`) et 7 unitaires (analyse stricte de la valeur, journal).
- Test inter-services : 81 tests, dont « codes OFF : appareil inconnu et adresse non vérifiée ouvrent une session » et les deux tests « codes ON » qui prouvent l'absence de session avant le code.
- Frontend : `tsc` propre, 370 tests (cas `created` inclus).

## 6. Activer ou couper (serveur)
1. Prérequis avant `true` : identité SES vérifiée, SES sorti du bac à sable, `AWS_REGION` et `EMAIL_FROM` renseignés, rôle IAM avec `ses:SendEmail`. Faire un envoi de test.
2. Éditer `backend/auth-service/.env` (dossier `shared/` du serveur, voir `deploy/env/compose.env.example`) : `ACCOUNT_EMAIL_CODES_ENABLED=true` (ou `false`). Pas de secret dans cette ligne.
3. Redémarrer seulement auth-service ; lire le journal : `Account e-mail codes {"enabled":true}` et aucune erreur `REQUIRED`.
4. Retour arrière : remettre `false` et redémarrer. Aucune migration : les comptes créés pendant `false` verront la demande de code à la première connexion après `true`.

## 7. En entretien
Une fonctionnalité de sécurité dépendait d'un service externe non prêt (SES). J'ai ajouté un interrupteur désactivé par défaut, strict (seul `true` active), appliqué des deux côtés (API et interface), avec journal de démarrage et erreur explicite en cas de mauvaise configuration. Les tests couvrent les deux états, y compris la bascule.

**Non vérifié** : staging et production (fichier `.env` réel du serveur, chemin exact de `shared/`), envoi réel par SES, passage de `false` à `true` sur des comptes réels.
