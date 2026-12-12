# Staging : recherche par probabilité

La fonctionnalité est métier ; cette fiche décrit seulement l'opération de déploiement et la récupération des données staging nécessaire à sa validation.
Symptôme : staging était à 500/500 appels et sans analyse en cache, bien que PostgreSQL conserve 56 analyses du jour. Le filtre ne pouvait pas montrer ces résultats. La cause de l'expiration/cache et du budget est décrite dans le lab provider-efficiency.
Solution opérationnelle : réutiliser ces snapshots existants dans Redis, sans calcul fournisseur, modification du ledger ou relèvement du quota. L'outil validé écrit uniquement les clés absentes (SET NX), avec expiration et vérification des dates.

Depuis `.worktrees/probability-search`, commandes réellement exécutées :
```powershell
gh pr view 104 --json headRefOid,statusCheckRollup
gh run view 47506138934 --json status,conclusion
gh workflow run cd.yml --repo anicethermannzie/OnzScore --ref feature/probability-search -f environment=staging -f sha=8b378dd726138460ff0c8d9f5f98cff670317254
gh run view 47506881471 --json status,conclusion
# outil déjà versionné dans le worktree provider-efficiency ; adapter le chemin local
Get-Content -Raw ../provider-efficiency/ops/maintenance/restore_prediction_cache.py | ssh deploy@<serveur> 'docker exec -i onzscore-staging-prediction-service-1 python -'
Get-Content -Raw ../provider-efficiency/ops/maintenance/restore_prediction_cache.py | ssh deploy@<serveur> 'docker exec -i onzscore-staging-prediction-service-1 python - --apply'
```
CI 47506138934 et qualité 47506138920 réussies. L'outil a d'abord été refusé par le contrôle automatique, puis autorisé après inspection : transaction SQL readonly, dry-run sans écriture, aucune écriture hors cache absent en mode apply. Dry-run : 56 lignes, 112 clés éligibles, zéro invalide. Application : 112 clés restaurées, zéro écrasement. Aucun compte utilisateur ni secret lu dans les sorties.
Déploiement staging terminé : CD 47506881471 réussi, release 8b378dd726138460ff0c8d9f5f98cff670317254, huit conteneurs healthy, gateway OK et page /matches HTTP 200. À ce stade la production restait 07920c0a, avant l'accord explicite ci-dessous.
```powershell
ssh deploy@<serveur> "readlink -f /opt/onzscore/staging/current; curl -fsS http://127.0.0.1:8081/health; curl -s -o /dev/null -w '\nMATCHES_PAGE_HTTP=%{http_code}\n' http://127.0.0.1:8081/matches; docker ps --filter name=onzscore-staging --format '{{.Names}} {{.Status}}'; readlink -f /opt/onzscore/production/current"
```
Vérification via Python urllib depuis le serveur : `/api/predictions/today?tz=UTC` répond encore 429 après restauration, car la route dépend d'un calendrier manquant et le budget staging reste épuisé. Les 56 snapshots sont restaurés, mais leur présence seule ne rétablit pas ce chemin API. Aucun résultat réel du filtre sur staging revendiqué ; parcours complet validé localement avec API simulée. Ne pas confondre déploiement réussi et disponibilité des données du fournisseur.

Production : accord explicite reçu après livraison staging et information sur sa limite de données. Promotion du même SHA 8b378dd7, CD 47508907083 réussi. Commandes exécutées depuis la même racine :
```powershell
gh workflow run cd.yml --repo anicethermannzie/OnzScore --ref feature/probability-search -f environment=production -f sha=8b378dd726138460ff0c8d9f5f98cff670317254
gh run view 47508907083 --json status,conclusion
ssh deploy@<serveur> "readlink -f /opt/onzscore/production/current; curl -fsS http://127.0.0.1:8080/health; curl -s -o /dev/null -w '\nMATCHES_PAGE_HTTP=%{http_code}\n' http://127.0.0.1:8080/matches; docker ps --filter name=onzscore-production --format '{{.Names}} {{.Status}}'"
curl.exe -s -o NUL -w "PUBLIC_MATCHES_HTTP=%{http_code}\n" https://onzscore.com/matches
```
Résultats : SHA exact confirmé ; huit conteneurs sains ; santé gateway, page interne et publique HTTP 200. Sondes anonymes via urllib depuis le serveur : `/api/predictions/today?tz=UTC` HTTP 200 avec 91 analyses, marchés 1570476 HTTP 200 et cached=true. Les données restaurées lors du hotfix précédent sont donc conservées. Aucun compte abonné utilisé et aucun coupon réel créé pour la vérification.
Retour arrière production : même workflow, environment=production et SHA 07920c0a310174cc2bd2b4cf318111909e5b439a (non exécuté).
Retour arrière : redéployer le SHA staging précédent 07920c0a310174cc2bd2b4cf318111909e5b439a via workflow cd, environment=staging (non exécuté). Les caches restaurés expirent automatiquement ; aucune suppression globale à faire.
Lab : PostgreSQL/Redis isolés, snapshots synthétiques, outil en dry-run puis apply. Vérifier qu'une clé existante n'est pas écrasée, que les probabilités et dates ne changent pas, et que l'expiration ne dépasse pas le coup d'envoi. Ne jamais utiliser la base ou le compteur production. Le parcours UI a été testé localement avec API simulée : trois marchés, seuils, sauvegarde FR/EN, 320/390/768 pixels et aucun chargement d'analyses supplémentaire pendant le filtrage.
