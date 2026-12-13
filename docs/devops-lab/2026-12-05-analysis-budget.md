# Analyses indisponibles : diagnostic production

Symptômes : fiches sans analyse et promotion VIP incorrecte malgré abonnement. Les services restent healthy.
Cause établie du blocage des analyses : journal match-service à 08:52 UTC, `API-Football rolling request budget`, used=6000, limit=6000. Le garde-fou interne refuse les nouveaux appels non servis par cache avec HTTP 429. Les journaux prediction-service confirment les 429 sur fixtures, statistiques et cotes. Ce n'est pas la preuve d'une limite imposée directement par le fournisseur ni d'un abonnement VIP expiré.
Le code providerBudget utilise une fenêtre glissante de 24 heures (ZSET Redis). Les places se libèrent progressivement ; aucun rétablissement complet à minuit n'est garanti.

Audit complémentaire, 08:55–08:58 UTC :
- Fenêtre de journaux disponible sur le conteneur courant : 4 décembre 17:02 au 5 décembre 08:55 UTC, pas l'intégralité des 24 heures.
- Compteurs source : /fixtures 4467 tentatives dont 1578 erreurs ; /teams/statistics 798 dont 98 erreurs ; /odds 675 dont 53 erreurs ; H2H 95 dont 2 erreurs. `outbound` incrémente avant le garde-fou ; ne pas additionner ces tentatives comme des appels facturés. Aucun succès de lecture du cache source enregistré dans cette période ; les caches de routes peuvent toutefois éviter d'appeler cette couche.
- Lecture des scores du ZSET : près de 6000 réservations encore dans la fenêtre ; heures pleines calmes à 132–137 réservations/h, pics 591 à 01h, 490 à 06h et 613 à 08h UTC. Premier message de saturation conservé : 4 décembre 21:12 UTC. Le compteur n'a pas été remis à zéro au déploiement.
- Cause structurelle établie : getLiveMatches utilise live=all sans limiter aux ligues suivies ; ENABLE_LIVE_POLLING=true et flag actif. Polling 30 s = jusqu'à 2880 appels/j ; calendrier 5 min = 288 appels/j. Ensemble : estimation 3168/j si live actif toute la journée, cohérente avec le plancher observé de 132/h, sans attribution exacte possible de chaque /fixtures.
- Amplification des calculs : /predictions/today lance un lot pour toute la journée ; choix gratuit et génération de coupons lancent aussi des lots. Chaque construction peut demander fixture, deux statistiques, H2H et cotes. Caches base et marchés distincts, durée 1800 s ; un simple sémaphore limite la concurrence, pas le coût total du lot. Un même chemin fixture a été demandé 79 fois par prediction-service (pas nécessairement 79 appels fournisseur grâce au cache de route).
- Redis sain : 22.63 Mo, zéro éviction, 247 clés provider:v1. Pas de preuve d'une perte de cache par manque de mémoire. Warm-up désactivé ; publication quotidienne exécutée à 00:05 et 06:05. Ces tâches ne suffisent pas à expliquer seules tous les pics ; l'attribution exacte entre visiteurs et jobs reste limitée par la télémétrie actuelle.

Mesures exécutées : scripts Python transmis à `ssh deploy@<serveur> python3 -`, lisant `docker logs --since 24h` et agrégeant uniquement compteurs, routes et horaires ; scripts Node transmis à `docker exec -i onzscore-production-match-service-1 node`, utilisant le client Redis déjà configuré, INFO stats/memory, nombre des caches provider et scores temporels du budget. Aucun identifiant utilisateur, secret ou contenu de souscription extrait. Aucun appel API-Football émis par le diagnostic.

Diagnostic exécuté depuis `.worktrees/vip-match-state` (hôte remplacé par un placeholder) :
```powershell
ssh deploy@<serveur> "date -u; docker ps --filter name=onzscore-production --format '{{.Names}} {{.Status}}'; docker logs --since 30m --tail 100 onzscore-production-prediction-service-1 2>&1; docker logs --since 30m --tail 70 onzscore-production-match-service-1 2>&1"
Get-Content backend/match-service/src/services/providerBudget.js -TotalCount 100
```
Les commandes consultent l'état et les erreurs récentes, puis confirment le mécanisme de comptage. Huit conteneurs sains ; HTTP 429 effectivement propagé aux routes de marchés et au pronostic gratuit.

Action réalisée : diagnostic en lecture seule. Aucun compteur réinitialisé, quota augmenté, redémarrage ou déploiement. Le faux paywall est corrigé séparément dans PR 102, sans rétablir les données manquantes.
Correctifs recommandés : limiter le suivi live aux besoins des compétitions suivies ; partager les données déjà présentes dans les listes ; séparer fraîcheur des scores et durée de vie des analyses avant match ; mutualiser calculs base/marchés et réserver un budget aux analyses avant les tâches non prioritaires. Ajouter une mesure par origine et nombre de requêtes effectivement réservées pour valider les gains. Aucun de ces changements appliqué par cet audit ; staging puis validation humaine avant production.
Document publié avec `git add docs/devops-lab/2026-12-05-analysis-budget.md docs/runbooks/2026-12-05-analysis-budget.md`, commit conventionnel de diagnostic et `git push origin fix/vip-match-state`. Aucun déploiement de code ni retour arrière nécessaire pour cette collecte en lecture seule.
Lab : Redis et fournisseur simulés, budget réduit, consommer les réservations puis vérifier le 429 et l'accès aux données cachées. Ne pas utiliser la clé ni les compteurs de production. Ce lab n'a pas été exécuté pendant le diagnostic.
