# Promotion du design OnzScore — 12 décembre 2026

## Contexte et cause
Promotion explicitement autorisée après livraison staging. Aucun incident : accueil allégé, aperçus FR/EN et alertes Matchs regroupées. Aucun changement de configuration ni migration. La tâche de promotion est distincte de la retouche fonctionnelle.

## Release et validations
Code applicatif : `0816897715b5fe12fd855c49c8a367b22091fd4b`. [Staging 48956302239](https://github.com/anicethermannzie/OnzScore/actions/runs/48956302239) réussi, conteneurs sains et HTTP 200. Le commit suivant `ae4453d9` corrige uniquement un test ; aucun changement du code déployé. [CI 48956632609](https://github.com/anicethermannzie/OnzScore/actions/runs/48956632609) réussie : 386 tests frontend, tests backend, builds et audits de sécurité. [PR 106](https://github.com/anicethermannzie/OnzScore/pull/106) ouverte, sans fusion nécessaire à la promotion manuelle.

[Production 48957966833](https://github.com/anicethermannzie/OnzScore/actions/runs/48957966833) réussie. Le journal confirme la release 0816897, les healthchecks, le smoke test HTTP 200 et `== OK ==`. Accueil et Matchs publics : HTTP 200. Nouveau titre servi confirmé : Today’s matches, backed by numbers. Version publique passée de `mxa8pjrf` à `mxk74yt3`. Aucun rollback nécessaire.

## Commandes exécutées
Depuis `.worktrees/design-simplify`, PowerShell avec gh authentifié :
```powershell
gh pr view 106 --repo anicethermannzie/OnzScore --json headRefOid,state,statusCheckRollup
gh run view 48956302239 --repo anicethermannzie/OnzScore --json conclusion,headSha
curl.exe -fsS --max-time 20 https://onzscore.com/version
gh workflow run cd.yml --repo anicethermannzie/OnzScore --ref design/simplify-product-surfaces -f environment=production -f sha=0816897715b5fe12fd855c49c8a367b22091fd4b
gh run view 48957966833 --repo anicethermannzie/OnzScore --json status,conclusion
gh run view 48957966833 --repo anicethermannzie/OnzScore --job 150580939459 --log | Select-String -Pattern 'déploiement production|smoke test OK|== OK ==' | Select-Object -Last 4
curl.exe -fsS --max-time 30 -o output/production-home.html -w 'HOME_HTTP=%{http_code}\n' https://onzscore.com/
curl.exe -fsS --max-time 20 -o NUL -w 'MATCHES_HTTP=%{http_code}\n' https://onzscore.com/matches
git add docs/devops-lab/2026-12-12-promotion-design.md
git commit -m "docs(ops): record approved design production promotion"
git push
```
Les lectures confirment les validations. Le workflow construit les images du SHA, prépare un bundle propre à production, attend les healthchecks puis teste HTTP ; il revient à la release précédente en cas d’échec. Le HTML téléchargé a été lu avec Node : extraction du premier H1 et contrôle du nouveau titre, résultat true. La fiche est versionnée séparément pour conserver la release applicative approuvée.

## Retour arrière et lab
Identifier la release précédente dans le journal serveur puis relancer le même workflow avec `environment=production` et son SHA exact. Dernière release production documentée avant cette opération : `8b378dd726138460ff0c8d9f5f98cff670317254` ; confirmer la cible avant restauration. Aucun rollback exécuté.
Pour reproduire : dépôt, registre et serveur isolés, secrets de test, workflow ciblant staging, contrôle HTTP puis simulation d’un healthcheck défaillant. Adapter hôtes, projet Compose et chemins ; ne pas utiliser les données ni les clés de production. Cette simulation n’a pas été exécutée ici.
