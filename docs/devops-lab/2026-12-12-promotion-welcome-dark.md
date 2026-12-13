# Promotion du parcours de bienvenue sombre — 12 décembre 2026

## Contexte et solution
Après validation staging, le propriétaire autorise explicitement la production. Le parcours /welcome utilisait l’ancien layout clair, hors du thème sombre de l’application. Le correctif réutilise les tokens du workspace, avec un en-tête logo/langue et sans ancienne navigation inférieure. Les deux étapes, leurs sélections et les contrôles sont lisibles ; aucune modification des permissions, des données ou des redirections, aucune migration.

## Validation avant promotion
Release : `8d3ba758a2b05b540f403176ea031cff4f99a73d`, [PR 107](https://github.com/anicethermannzie/OnzScore/pull/107). [Staging 49047317908](https://github.com/anicethermannzie/OnzScore/actions/runs/49047317908) et [CI 49047319075](https://github.com/anicethermannzie/OnzScore/actions/runs/49047319075) réussis. Parcours vérifié localement avec un utilisateur synthétique temporaire, en FR/EN à 320/390 pixels ; fixture retirée avant commit et authentification réelle conservée.

## Commandes réellement exécutées
Depuis `.worktrees/welcome-dark`, PowerShell avec gh authentifié :
```powershell
gh run view 49047317908 --repo anicethermannzie/OnzScore --json conclusion,headSha
gh run view 49047319075 --repo anicethermannzie/OnzScore --json conclusion
gh workflow run cd.yml --repo anicethermannzie/OnzScore --ref fix/welcome-dark-theme -f environment=production -f sha=8d3ba758a2b05b540f403176ea031cff4f99a73d
```
Le workflow construit les images du SHA validé, déploie le bundle propre à production, attend les healthchecks et teste HTTP. Le serveur revient à sa release précédente en cas d’échec.

## Résultat
[Production 49048269145](https://github.com/anicethermannzie/OnzScore/actions/runs/49048269145) réussi. Release 8d3ba75 confirmée dans le journal, healthchecks validés et smoke test HTTP 200. /welcome et /matches publics : HTTP 200. Le HTML /welcome contient bien le layout sombre et le nouvel en-tête minimal. Version publique : mxl4hbt3. Aucun rollback nécessaire. La visite anonyme valide le layout initial ; les deux étapes connectées ont été vérifiées localement avant la revue staging.

## Retour arrière et lab
Relancer le même workflow avec environment=production et le SHA précédent `0816897715b5fe12fd855c49c8a367b22091fd4b`, après vérification de la cible dans les journaux serveur. Aucun rollback exécuté.
Lab : utiliser un dépôt, un registre et un serveur isolés, avec comptes et secrets de test. Déployer sur staging, vérifier les deux étapes connecté et la redirection anonyme, puis simuler un healthcheck défaillant pour observer le rollback. Adapter les hôtes et chemins ; cette simulation n’a pas été exécutée ici. Ne pas utiliser les données de production.

Vérifications finales exécutées dans le même dossier :
```powershell
gh run view 49048269145 --repo anicethermannzie/OnzScore --json status,conclusion
gh run view 49048269145 --repo anicethermannzie/OnzScore --job 150871052203 --log | Select-String -Pattern 'déploiement production|smoke test OK|== OK ==' | Select-Object -Last 3
curl.exe -fsS --max-time 30 -o output/production-welcome.html -w 'WELCOME_HTTP=%{http_code}\n' https://onzscore.com/welcome
curl.exe -fsS --max-time 20 -o NUL -w 'MATCHES_HTTP=%{http_code}\n' https://onzscore.com/matches
curl.exe -fsS --max-time 20 https://onzscore.com/version
git add docs/devops-lab/2026-12-12-promotion-welcome-dark.md
git commit -m "docs(ops): record approved welcome theme production promotion"
git push
```
Le HTML a été lu avec Node : présence de data-workspace et du nouvel en-tête, deux contrôles true. La fiche est versionnée séparément pour conserver le SHA applicatif approuvé.
