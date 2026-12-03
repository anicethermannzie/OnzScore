# Promotion production : contrôle sécurité préalable

## Symptôme et cause
Demande de promotion du nouveau logo, après staging 777f901.
La CI de develop de55c3bb échoue : paquets Alpine HIGH corrigibles,
engine.io 6.6.10 et ws 8.21.3 vulnérables dans notification-service.
`apk add --upgrade curl` ne met pas à jour tous les paquets du système.
Le CD ne passait pas APK_REFRESH, donc pouvait réutiliser une ancienne couche.

## Diagnostic
`gh run view 46972141913 --repo anicethermannzie/OnzScore --log-failed`
`gh run download 46972141913 --repo anicethermannzie/OnzScore --name security-reports-de55c3bba44f1578564f1c4bafcc1643ffbd172b --dir .security-release-dec03`
Rapports : BusyBox >=1.37.0-r32, OpenSSL >=3.5.10-r0,
engine.io >=6.6.12 et ws >=8.23.0 corrigent les findings de ce scan.
VPS, lecture seule : `docker inspect <frontend> --format '{{.Config.Image}}'`.
État initial : staging 777f901 ; production 2f7840ec.

## Correctif
Worktree isolé : `.worktrees/release-dec03`, branche fix/dec03-release-security.
`git fetch origin develop main`
`git worktree add .worktrees/release-dec03 -b fix/dec03-release-security origin/develop`
Mise à jour de tous les paquets runtime Alpine ; APK_REFRESH lié au SHA en CI/CD.
Depuis backend/notification-service : `npm.cmd update engine.io ws --package-lock-only --ignore-scripts`
Lockfile : engine.io 6.6.13, ws 8.23.1 ; override ws ^8.23.0.
`npm.cmd audit --omit=dev --json` : aucune vulnérabilité runtime npm signalée.

## Vérification et livraison
Notification : 316 tests passent ; tests complets et builds CI verts.
Scan des six images contrôlées : 0 HIGH/CRITICAL corrigible.
Preuve CI : https://github.com/anicethermannzie/OnzScore/actions/runs/47162136652
Correctif 646d97dc, PR https://github.com/anicethermannzie/OnzScore/pull/97 (ouverte).
Depuis la racine du worktree : `git add <fichiers du correctif>` puis
`git commit -m "fix(security): refresh runtime packages and websocket dependencies"`
`git push -u origin fix/dec03-release-security`
`gh workflow run cd.yml --repo anicethermannzie/OnzScore --ref fix/dec03-release-security -f environment=staging -f sha=646d97dc790e3a267d84a938f74bc8192e90b496`
CD staging : https://github.com/anicethermannzie/OnzScore/actions/runs/47163933641
CD staging réussi, sans fusion de branche.
Staging : https://staging.onzscore.com ; version 646d97dc confirmée par docker inspect.
Depuis le VPS : `docker ps --filter name=onzscore-staging --format '{{.Names}} {{.Status}}'`
montre huit services healthy ; `curl -fsS http://127.0.0.1:8081/health` répond HTTP 200.
`curl -fsS http://127.0.0.1:8081/brand/eleven-ball-256.png | sha256sum` confirme le logo (7ec1513f).
Accord explicite après staging : « Approve production » (3 décembre 2026).
`gh workflow run cd.yml --repo anicethermannzie/OnzScore --ref fix/dec03-release-security -f environment=production -f sha=646d97dc790e3a267d84a938f74bc8192e90b496`
CD production réussi : https://github.com/anicethermannzie/OnzScore/actions/runs/47165916904
VPS : huit conteneurs production healthy ; image frontend 646d97dc confirmée.
`curl -fsS http://127.0.0.1:8080/health` répond HTTP 200 ; le logo garde son empreinte.
`docker exec onzscore-production-nginx-1 nginx -t` réussit.
Public : `curl.exe -sS -o NUL -w '%{http_code}' https://onzscore.com/` retourne 200,
comme /health et /brand/eleven-ball-256.png ; /sw.js annonce onzscore-v5-eleven.
Déploiement manuel du SHA validé ; PR #97 reste ouverte, branches non fusionnées.

## Retour arrière et lab
Rejouer dans une branche de lab : construire les images et contrôler les rapports CI.
Adapter les noms de branche et ne jamais sélectionner production pour un exercice.
Un retour arrière opérationnel utilise le SHA précédent via le workflow CD staging,
puis production uniquement après accord ; ce retour arrière n'a pas été exécuté.

## En entretien
Une promotion a révélé un contrôle sécurité rouge avant toute modification production.
La mise à jour de curl seule laissait des bibliothèques système vulnérables.
Le correctif actualise tous les paquets et rend leur rafraîchissement explicite par release.
