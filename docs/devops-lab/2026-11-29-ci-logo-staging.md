# CI et préparation staging — identité Eleven

## Symptôme et cause
La CI de la PR #95 échoue : `sudo: apt-key: command not found`.
Le runner ne fournit plus apt-key. Le scan fonctionnel de la PR #94 révèle aussi
six vulnérabilités HIGH/CRITICAL corrigibles dans Nginx 1.30.6.

## Diagnostic
Depuis la racine du dépôt :
`gh run view 46325101133 --repo anicethermannzie/OnzScore --log-failed`
`gh run view 46322568466 --repo anicethermannzie/OnzScore --log-failed`
Les rapports téléchargés confirment que seul api-gateway est concerné.
`docker manifest inspect nginx:1.30.8-alpine` confirme la disponibilité de l'image.

## Correctif
Les deux workflows installent la clé dans un keyring, avec `signed-by` et la suite
`generic`. Le Dockerfile gateway utilise Nginx 1.30.8 Alpine, sans changer les routes.
[Avis officiels Nginx](https://nginx.org/en/security_advisories.html).
`git show bcc1b1f --format= -- .github/workflows/ci.yml .github/workflows/security.yml | git apply`
`docker build --pull -t onzscore-gateway-logo-gate:local backend/api-gateway`

## Vérification et livraison
La construction locale et les contrôles CI sont à confirmer avant fusion.
PR : https://github.com/anicethermannzie/OnzScore/pull/95
La fusion autorisée vise develop et staging uniquement. Production non exécutée.

## Retour arrière et lab
Dans une branche de lab, reprendre ces modifications et lancer la construction
Docker puis la CI sur une PR. Ne pas fusionner dans develop pour un simple exercice.
Le retour arrière se fait par revert du commit correctif puis redéploiement staging.
Ne pas réintroduire une version vulnérable en production.

## En entretien
Le contrôle sécurité échouait avant même le scan, à cause d'apt-key supprimé.
Après réparation de l'installation, le scan a identifié une image Nginx vulnérable.
La livraison est conditionnée par une CI verte et une validation staging avant production.
