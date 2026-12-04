# Promotion production : contrôle sécurité préalable

## Symptôme et cause
Demande de promotion du nouveau logo, après staging 777f901.
La CI de develop de55c3bb échoue : paquets Alpine HIGH corrigibles,
engine.io 6.6.10 et ws 8.21.3 vulnérables dans notification-service.
`apk add --upgrade curl` ne met pas à jour tous les paquets du système.
Le CD ne passait pas APK_REFRESH, donc pouvait réutiliser une ancienne couche.

## Diagnostic
Depuis la racine du dépôt :
`gh run view 46972141913 --repo anicethermannzie/OnzScore --log-failed`
`gh run download 46972141913 --repo anicethermannzie/OnzScore --name security-reports-de55c3bba44f1578564f1c4bafcc1643ffbd172b --dir .security-release-dec03`
Rapports : BusyBox >=1.37.0-r32, OpenSSL >=3.5.10-r0,
engine.io >=6.6.12 et ws >=8.23.0 corrigent les findings de ce scan.
VPS, lecture seule : `docker inspect <frontend> --format '{{.Config.Image}}'`.
Staging : 777f901 ; production : 2f7840ec. Aucun déploiement production exécuté.

## Correctif
Worktree isolé : `.worktrees/release-dec03`, branche fix/dec03-release-security.
`git fetch origin develop main`
`git worktree add .worktrees/release-dec03 -b fix/dec03-release-security origin/develop`
Mise à jour de tous les paquets runtime Alpine ; APK_REFRESH lié au SHA en CI/CD.
Depuis backend/notification-service :
`npm.cmd update engine.io ws --package-lock-only --ignore-scripts`
Lockfile : engine.io 6.6.13, ws 8.23.1 ; override ws ^8.23.0.
`npm.cmd audit --omit=dev --json` : aucune vulnérabilité runtime npm signalée.

## Vérification et livraison
Tests, scan des images et déploiement staging : en attente.
Production suspendue jusqu'à la validation du staging corrigé par le propriétaire.

## Retour arrière et lab
Rejouer dans une branche de lab : construire les images et contrôler les rapports CI.
Adapter les noms de branche et ne jamais sélectionner production pour un exercice.
Un retour arrière opérationnel utilise le SHA précédent via le workflow CD staging,
puis production uniquement après accord ; ce retour arrière n'a pas été exécuté.

## En entretien
Une promotion a révélé un contrôle sécurité rouge avant toute modification production.
La mise à jour de curl seule laissait des bibliothèques système vulnérables.
Le correctif actualise tous les paquets et rend leur rafraîchissement explicite par release.
