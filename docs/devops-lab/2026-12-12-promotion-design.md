# Promotion du design OnzScore en production — 12 décembre 2026

## Contexte et validation
Promotion demandée explicitement après livraison staging. Aucun incident : accueil allégé, aperçus FR/EN et alertes Matchs regroupées. Aucun changement de configuration ni migration.

Release applicative : `0816897715b5fe12fd855c49c8a367b22091fd4b`, déployée sur staging par [CD 48956302239](https://github.com/anicethermannzie/OnzScore/actions/runs/48956302239). Conteneurs healthy et smoke test HTTP 200.
Le commit suivant `ae4453d9` corrige uniquement un test de routage ; il ne change pas le code déployé. [CI 48956632609](https://github.com/anicethermannzie/OnzScore/actions/runs/48956632609) et qualité PR réussies, dont les 386 tests frontend, builds et audits de sécurité. [PR 106](https://github.com/anicethermannzie/OnzScore/pull/106) reste ouverte ; aucune fusion requise pour cette promotion manuelle.

## Commandes exécutées
Depuis `.worktrees/design-simplify`, PowerShell avec `gh` authentifié :
```powershell
gh pr view 106 --repo anicethermannzie/OnzScore --json headRefOid,state,statusCheckRollup
gh run view 48956302239 --repo anicethermannzie/OnzScore --json conclusion,headSha
curl.exe -fsS --max-time 20 https://onzscore.com/version
gh workflow run cd.yml --repo anicethermannzie/OnzScore --ref design/simplify-product-surfaces -f environment=production -f sha=0816897715b5fe12fd855c49c8a367b22091fd4b
```
Ces lectures confirment les validations ; le dernier appel construit les images du SHA puis déploie le bundle propre à production. Le serveur attend les healthchecks, teste HTTP et revient à la release précédente en cas d'échec.

## Résultat
[CD production 48957966833](https://github.com/anicethermannzie/OnzScore/actions/runs/48957966833) : en cours. Vérifications finales à compléter.

## Retour arrière et lab
En cas de problème, identifier la release précédente dans le journal serveur, puis relancer le même workflow avec `environment=production` et son SHA exact. Le dernier SHA production documenté avant cette opération est `8b378dd726138460ff0c8d9f5f98cff670317254` ; confirmer la cible avant toute restauration. Aucun rollback exécuté.
Pour reproduire : dépôt de test, registre et serveur isolés, secrets de test, même workflow ciblant staging, contrôle HTTP puis simulation d'un healthcheck défaillant. Adapter hôtes, projet Compose et chemins ; ne pas utiliser les données ni les clés de production. Cette simulation n'a pas été exécutée ici.
