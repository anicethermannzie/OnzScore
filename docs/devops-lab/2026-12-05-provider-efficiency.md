# Budget API : réduire les appels inutiles

Incident : budget interne 6000/6000 sur 24 h glissantes, analyses bloquées par 429. Diagnostic initial : [audit](2026-12-05-analysis-budget.md). Polling live global de 30 s et calendrier de 5 min : jusqu'à 3168 appels/j avant analyses ; lots répétés et caches séparés ajoutent de la consommation.

Correctifs : live limité aux ligues OnzScore, cadence active d'une minute (1440 appels/j maximum pour ce job, hors démarrage) et cadence inactive de cinq minutes. Les données calendriers/live alimentent les lectures individuelles, cache de 30 s en jeu, cinq minutes maximum avant match et borné par le coup d'envoi. Les cotes sont partagées cinq minutes. Analyse avant match : jusqu'à six heures, bornée par le coup d'envoi ; une analyse complète remplit aussi le résumé 1X2. Filtrage VIP et ledger de résultats conservés. Aucun quota augmenté ou réinitialisé.

Référence fournisseur : https://www.api-football.com/documentation_v3 (live accepte les IDs de ligues ; recommandation d'un appel/minute en jeu).

Vérifications locales réellement exécutées depuis les dossiers indiqués :
```powershell
# backend/match-service : dépendances partagées avec le service du workspace
node node_modules/jest/bin/jest.js --runInBand --forceExit --silent
node node_modules/eslint/bin/eslint.js src/
# backend/prediction-service : interpréteur du venv local existant
<venv>/Scripts/python.exe -m pytest -q
<venv>/Scripts/python.exe -m ruff check src tests/test_prediction_cache_efficiency.py
```
Résultats avant publication : 142 tests matchs et 283 tests Python réussis (18 tests DB ignorés localement faute de DB ; la CI doit les exécuter). Un scénario supplémentaire borne le cache source au coup d'envoi. TypeScript/UI inchangés par cette optimisation ; la branche inclut le faux paywall de PR 102. Lab vingt fiches depuis un calendrier : un appel fournisseur au lieu de 21 ; bénéfice mesuré en test, pas encore en production.

Publication et staging : PR 103, SHA 07920c0a310174cc2bd2b4cf318111909e5b439a. CI 47502463475 et qualité 47502463500 réussies (dont PostgreSQL). CD 47503213808 réussi ; staging sert le SHA attendu, huit conteneurs sains et gateway OK. À ce stade la production restait 0be4f096, avant accord explicite de hotfix ci-dessous.

## Hotfix production et rétablissement
Le propriétaire a explicitement demandé la production immédiate vu l'indisponibilité pour ses abonnés, après information sur la limite staging. CD 47504138733 réussi, SHA 07920c0a installé. L'optimisation seule ne rend pas les appels consommés : un examen PostgreSQL en transaction read-only a trouvé 91 snapshots complets pour le 5 décembre et 83 pour le 6.
L'outil `ops/maintenance/restore_prediction_cache.py` restaure uniquement les clés absentes, avec SET NX et TTL borné. Il valide identifiant, date de calcul avant coup d'envoi, absence d'annulation et concordance de date ; conserve probabilités et date de génération ; ne modifie ni ledger ni budget et n'appelle aucun fournisseur.
```powershell
gh workflow run cd.yml --repo anicethermannzie/OnzScore --ref fix/provider-efficiency -f environment=production -f sha=07920c0a310174cc2bd2b4cf318111909e5b439a
gh run view 47504138733 --json status,conclusion
# depuis la racine du worktree, dry-run puis application explicite
Get-Content -Raw ops/maintenance/restore_prediction_cache.py | ssh deploy@<serveur> 'docker exec -i onzscore-production-prediction-service-1 python -'
Get-Content -Raw ops/maintenance/restore_prediction_cache.py | ssh deploy@<serveur> 'docker exec -i onzscore-production-prediction-service-1 python - --apply'
ssh deploy@<serveur> "readlink -f /opt/onzscore/production/current; docker ps --filter name=onzscore-production --format '{{.Names}} {{.Status}}'"
curl.exe -s -o NUL -w "PUBLIC_ANALYSIS_HTTP=%{http_code}\n" https://onzscore.com/api/predictions/1570476/markets
```
Dry-run : 174 lignes, 348 clés éligibles, zéro invalide. Application : 348 clés restaurées (174 analyses et 174 résumés), zéro écrasement. Le premier dry-run a révélé l'initialisation Redis manquante dans l'outil, corrigée avant application ; aucune écriture lors de cet échec.
Vérification via Python urllib depuis le serveur : gateway 200, marchés des fixtures 1570476 et 1557506 HTTP 200 avec cached=true et dates de génération originales ; `/api/predictions/today?tz=UTC` HTTP 200, 91 analyses. Les sondes étaient anonymes, donc plan=free/limited=true attendu ; aucun compte abonné utilisé. Le filtrage VIP reste côté serveur. Les prochains matchs sans snapshot peuvent encore dépendre du budget disponible ; aucun rétablissement de données inexistantes revendiqué.
Site public : marchés 1570476 HTTP 200 ; huit conteneurs healthy. L'ancien libellé de journal « 30s » subsistait, alors que le cron installé utilise une minute ; libellé corrigé dans le suivi du dépôt (aucun redéploiement nécessaire au rétablissement).
Retour arrière caches : expirent automatiquement ; ne pas effacer le ledger ni le compteur. En cas de snapshot suspect, examiner sa clé précise avant suppression, sans suppression globale. Outil de récupération conservé dans le dépôt ; pour un lab, utiliser PostgreSQL/Redis de test et des snapshots synthétiques, jamais les identifiants production.

Commandes réellement exécutées depuis la racine du worktree :
```powershell
git add backend/match-service/src backend/prediction-service/src backend/prediction-service/tests/test_prediction_cache_efficiency.py backend/prediction-service/.env.example docs/devops-lab/2026-12-05-provider-efficiency.md docs/runbooks/2026-12-05-provider-efficiency.md
git commit -m "fix(quota): reduce live polling and share prediction source data"
git push -u origin fix/provider-efficiency
gh pr create --repo anicethermannzie/OnzScore --base develop --head fix/provider-efficiency --title "fix(quota): reduce provider usage and preserve match analyses" --body-file .pr-body.txt
gh run view 47502463475 --json status,conclusion
gh workflow run cd.yml --repo anicethermannzie/OnzScore --ref fix/provider-efficiency -f environment=staging -f sha=07920c0a310174cc2bd2b4cf318111909e5b439a
gh run view 47503213808 --json status,conclusion
ssh deploy@<serveur> "readlink -f /opt/onzscore/staging/current; curl -fsS http://127.0.0.1:8081/health; docker ps --filter name=onzscore-staging --format '{{.Names}} {{.Status}}'; docker logs --since 4m onzscore-staging-match-service-1 2>&1 | grep -E 'scheduled|rolling request budget' | tail -5; readlink -f /opt/onzscore/production/current"
ssh deploy@<serveur> "curl --max-time 15 -s -w '\nMARKETS_HTTP=%{http_code}\n' http://127.0.0.1:8081/api/predictions/1557506/markets; curl -s -o /dev/null -w 'PAGE_HTTP=%{http_code}\n' http://127.0.0.1:8081/predictions/1557506"
```
La publication isole la correction ; les commandes gh valident la CI puis installent le SHA précis ; SSH confirme les services et l'état réel de l'API.

Tests supplémentaires dans les images staging, via scripts stdin `docker exec -i ... node` et `docker exec -i ... python -` : fournisseur/cache mémoire simulés, vingt fiches et calendrier = un appel, résumé provenant du cache complet, TTL 21600 s et borne 240 s à quatre minutes du coup d'envoi confirmés. Aucun fournisseur réel ni Redis réel utilisé par ces deux scénarios.
Limite de validation réelle : lecture du ZSET staging avant test = 500/500 sur 24 h ; la fiche HTML répond 200 mais l'analyse réelle 1557506 répond encore 429. Ce compteur n'a été ni effacé ni augmenté. Le déploiement économise les prochains appels ; il ne restaure pas rétroactivement les réservations consommées. Aucun gain de consommation sur trafic réel revendiqué à ce stade.
Retour arrière pertinent : redéployer 0be4f0967ccfe65a1cf3a55ec5bb4ea4e3be2381 dans l'environnement concerné via workflow cd (non exécuté).
Lab sans production : mocks fournisseur et Redis des tests, horloge contrôlée, vingt lecteurs du même calendrier ; vérifier un appel puis expiration des snapshots et des analyses au coup d'envoi. Utiliser une clé de test et un budget séparé si essai réel ; ne pas effacer le compteur production.
