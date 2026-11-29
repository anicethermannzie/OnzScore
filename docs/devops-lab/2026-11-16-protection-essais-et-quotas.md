# OnzScore : essais gratuits et budgets API

## Problème et cause établie

Chaque nouveau compte recevait immédiatement 3 jours de VIP. Le limiteur des
identifiants ignorait les réponses réussies : il freinait les erreurs de connexion,
mais ne constituait pas un plafond d’inscriptions. Le débit fournisseur était
limité par minute, sans budget partagé sur 24 heures. Une limite de débit ne borne
pas la dépense journalière.

## Solution

| Contrôle | Politique |
|---|---|
| Inscription | 20 soumissions/IP/heure, succès inclus, compteur PostgreSQL partagé |
| E-mail | Lien de 24 h, usage unique, renvoi limité à 3/adresse/heure et 20/IP/heure |
| Essai | 72 h à partir de la validation ; une attribution par empreinte e-mail et navigateur |
| API-Football | Production 6 000 + staging 500 appels réels/24 h glissantes ; marge 1 000 sur le forfait 7 500 |
| Nouveaux calculs | Visiteur 100, compte gratuit 150, VIP 600 par jour UTC ; 120/minute |
| Chat IA | Quotas existants 5/gratuit et 50/VIP/jour ; plafond collectif 300 en production, 30 sur staging/24 h glissantes |

Les résultats de prédiction en cache ne consomment pas de quota de calcul. Les
réponses fournisseur en cache ne consomment pas d’appel externe. Redis arbitre
atomiquement les budgets entre instances ; si le compteur est indisponible, les
nouveaux appels coûteux sont refusés. Les anciens résultats restent disponibles.
Une limite fournisseur ne devient pas une nouvelle prédiction à données neutres.
La file des appels fournisseur est bornée à 128 attentes. Des logs signalent 80 %
et 100 % du budget.

La migration `019_trial_abuse.sql` est additive. L’historique des anciens essais
est repris par lots ; leurs accès sont conservés. Les nouveaux essais attendent
la validation e-mail. Les jetons sont hachés, les identités sont protégées par
HMAC, les alias Gmail sont regroupés. Le cookie signé est HttpOnly, valable
180 jours ; les empreintes d’essais restent après suppression du compte.

**Limites :** ce dispositif ne prouve pas l’identité d’une personne. Une nouvelle
adresse et un navigateur réinitialisé peuvent encore contourner les signaux.
Une vérification téléphone ou paiement serait une étape supplémentaire. Les
budgets ne couvrent pas les autres logiciels utilisant la même clé fournisseur.
Le secret HMAC doit rester stable : ne pas changer `TRIAL_IDENTITY_SECRET` après
la première attribution sans migration des empreintes ; à défaut, la clé utilisée
est `JWT_REFRESH_SECRET`, qui doit donc rester stable pour cet historique.

L’audit a également identifié des dépendances vulnérables : Next.js passe de
16.4.1 à 16.4.6, avec correctifs transitifs de `follow-redirects` et `source-map-js`.
`npm audit --omit=dev` ne signale plus de vulnérabilité sur les services vérifiés
et le frontend. Cela ne constitue pas un audit de sécurité exhaustif.

## Configuration et dépendances de la revue staging

Le propriétaire confirme le 16 novembre 2026 que les vraies clés Turnstile sont
déjà installées sur staging et production aux emplacements ci-dessous. Elles ne
sont pas copiées dans Git, les logs ou cette PR. Il n'est pas nécessaire de les
installer de nouveau :

| Fichier sur le serveur | Variable |
|---|---|
| `/opt/onzscore/<environnement>/shared/frontend/.env` | `TURNSTILE_SITE_KEY=<clé publique du widget de cet environnement>` |
| `/opt/onzscore/<environnement>/shared/backend/auth-service/.env` | `TURNSTILE_SECRET_KEY=<clé secrète du même widget>` |

Le widget staging autorise `staging.onzscore.com`, celui de production
`onzscore.com`. `CORS_ORIGIN` dans auth-service doit être l’origine HTTPS
correspondante. La clé publique est servie à l’exécution, sans nouveau build ;
la clé secrète ne va jamais dans le frontend, Git, les logs ou le chat.
Les fichiers `shared/` sont recopiés dans la release lors du déploiement :
relancer le déploiement après leur modification. Protéger les fichiers par des
permissions restrictives. Vérifier aussi `AWS_REGION`, `EMAIL_FROM` et les droits
SES avant le test d’un véritable e-mail. **SES reste non configuré** : aucun
e-mail réel de validation, de renvoi ou de récupération de mot de passe ne peut
être considéré comme délivré. Les nouveaux comptes restent gratuits et leur
essai ne démarre pas tant que la validation réelle n'a pas abouti. Les tests de
lab utilisent des e-mails capturés, pas une preuve de délivrabilité SES.

Sur staging/production, une clé secrète absente bloque les nouvelles inscriptions
au lieu de désactiver silencieusement la protection. Les clés officielles de test
sont refusées lorsque auth-service est en mode production. Le login des comptes
existants reste disponible.

## Commandes réellement utilisées

Depuis la racine du worktree isolé, PowerShell :

```powershell
git fetch origin main develop
git switch -c security/trial-and-api-abuse origin/main
py -3.11 -m unittest discover -s ops/deploy/tests -v
git diff --check -- .github backend deploy frontend ops
```

Dans `backend/auth-service`, puis `backend/match-service` :

```powershell
npm.cmd ci
npm.cmd test -- --runInBand
npm.cmd run lint
```

Dans `frontend` :

```powershell
npm.cmd install --save-exact next@16.4.6
npm.cmd update follow-redirects source-map-js
npm.cmd audit --omit=dev --json
npm.cmd test -- --reporter=dot
npm.cmd run lint
$env:NEXT_PUBLIC_API_URL='/api'
npm.cmd run build
```

Dans `backend/prediction-service` :

```powershell
$env:USAGE_TEST_REDIS_PORT='56379'
$env:DEBUG='false'
.venv/Scripts/python.exe -m pytest -q
.venv/Scripts/python.exe -m ruff check src tests/test_usage_limits.py
```

## Reproduire dans un lab, jamais sur la base production

Deux conteneurs dédiés ont été créés sur des ports loopback, sans modifier ceux
du projet. Le mot de passe a été généré aléatoirement et gardé uniquement dans
un fichier temporaire local ; ne pas le recopier dans ce document.

```powershell
$labPassword=[guid]::NewGuid().ToString('N')
docker run -d --name onzscore-abuse-lab-pg -p 127.0.0.1:55433:5432 -e "POSTGRES_PASSWORD=$labPassword" -e POSTGRES_DB=onzscore_abuse_lab postgres:16-alpine
docker run -d --name onzscore-abuse-lab-redis -p 127.0.0.1:56379:6379 redis:7-alpine
```

Dans auth-service, définir `DB_HOST=127.0.0.1`, `DB_PORT=55433`,
`DB_NAME=onzscore_abuse_lab`, `DB_USER=postgres`, `DB_PASSWORD` avec le secret du
lab, et des secrets JWT réservés au lab, puis :

```powershell
node tests/trialAbuse.postgres.cjs
```

Ce test traverse HTTP, les modèles et PostgreSQL ; les e-mails sont capturés,
jamais envoyés. Il vérifie le refus du VIP avant validation, les 72 h, le jeton
à usage unique, la concurrence, la recréation et la conservation des anciens accès.
Il refuse une base dont le nom/hôte ne correspond pas à un environnement de test.

Dans match-service :

```powershell
$env:REDIS_HOST='127.0.0.1'; $env:REDIS_PORT='56379'
node tests/providerBudget.redis.cjs
```

Deux instances simulent 40 appels concurrents pour un budget de 7 : exactement
7 sont autorisés. Le cache reste lisible. Aucun appel API-Football n’est émis.
Le test navigateur local a traversé le véritable widget Turnstile de test,
l’inscription, PostgreSQL et la validation de l’e-mail capturé, en français et
anglais. Un navigateur distinct sur la même IP peut obtenir son propre essai.
Les clés du lab sont celles de la documentation officielle, pas celles du site.

## Publication et revue

PR demandée uniquement vers `develop`. Aucune fusion ni aucun déploiement staging
ou production ne doit être exécuté avant la commande explicite `merge NN` du
propriétaire. Les clés Turnstile présentes sur le serveur ne valent pas une
autorisation de fusion. La validation CI de la PR ne déploie pas à elle seule.
Résultats locaux : 174 tests auth, 131 tests matchs, 274 tests Python
(16 tests d’infrastructure ignorés), 338 tests frontend ; lint, Ruff et build
Next.js 16.4.6 réussis. Nginx (`nginx -t`) et Compose
(`docker compose ... config --quiet --no-env-resolution`) validés.
Publication : commit fonctionnel `715915e5`, branche `security/trial-and-api-abuse`,
[PR #92 vers develop](https://github.com/anicethermannzie/OnzScore/pull/92).
La CI GitHub est à suivre dans la PR. Aucun déploiement n'a été lancé ; attendre
la commande explicite `merge 92` avant toute fusion vers staging.
La production n’est pas autorisée pour cette nouvelle tâche.

Après autorisation de fusion et déploiement staging : vérifier le widget réel,
le rejet des jetons invalides et le login d'un compte existant. Une inscription
peut créer un compte gratuit, mais **la revue du parcours e-mail et de l'essai
reste bloquée jusqu'à la configuration de SES**. Ensuite seulement, utiliser une
adresse contrôlée, recevoir le lien, le valider une fois et vérifier qu'un second
compte dans le même navigateur reste gratuit.
Ne pas provoquer de rafale sur le fournisseur : les plafonds se testent dans le lab.

Retour arrière prévu, **non exécuté** : redéployer la dernière image saine avec
le workflow CD et son SHA. Conserver les tables et empreintes, ne pas supprimer
la migration. L’ancienne image rétablit aussi l’ancienne politique d’essai :
restreindre temporairement les inscriptions au niveau de l’entrée si nécessaire.

```powershell
# Retour arrière staging seulement, remplacer le SHA ; commande non exécutée.
gh workflow run cd.yml --repo anicethermannzie/OnzScore --ref develop -f environment=staging -f sha='<SHA_SAIN>'
# Pour production : accord explicite du propriétaire requis, puis environment=production.
```

## Références

- [Turnstile : validation serveur](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)
- [Clés officielles de test](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)
- [Réinitialisation du quota fournisseur](https://www.api-football.com/terms)
- [Avis Next.js corrigé](https://github.com/advisories/GHSA-mfr8-8qww-v76h)

## Articulation avec les codes e-mail (#87), après fusion de develop (2026-11-29)

- **Migration** : renommée `019_trial_abuse.sql` (016 à 018 appartiennent aux codes e-mail). Elle est idempotente : un staging qui l'a déjà appliquée sous l'ancien nom `016_trial_abuse.sql` la rejoue sans erreur ni perte (testé dans `trialAbuse.postgres.cjs`). Les migrations 016 à 018 de #87 ne sont pas modifiées.
- **`ACCOUNT_EMAIL_CODES_ENABLED=false` (défaut)** : l'inscription envoie le lien de validation (24 h) via le mailer commun ; l'essai démarre à la validation du lien. La connexion reste sans code.
- **`ACCOUNT_EMAIL_CODES_ENABLED=true`** : le code à 6 chiffres est la vérification et lance le même essai (une attribution par empreinte e-mail et navigateur) ; aucun lien n'est envoyé en plus.
- Les deux voies passent par `emailVerificationModel.verifyUser` : un essai ne peut pas être attribué deux fois.
- Les envois (lien ou code) passent par `services/mailer.js` : un échec est journalisé avec sa cause, sans adresse ni secret, et ne bloque pas l'inscription.
