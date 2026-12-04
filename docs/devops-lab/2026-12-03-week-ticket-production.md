# Promotion Week Ticket et alertes

## Symptôme
Fonctionnalités validées par le propriétaire en staging, puis promotion production autorisée.
Le premier essai staging n'avait pas produit neuf sélections : son plafond API de 500 était atteint.

## Cause
La génération parcourait vendredi avant samedi et dimanche. Le budget est une fenêtre
glissante de 24 heures, pas une remise à zéro à minuit UTC. Les candidats des trois jours
sont désormais entrelacés dans un seul prédicteur à concurrence bornée.

## Diagnostic
Depuis `.worktrees/week-ticket` :
`gh run view 47234026866 --repo anicethermannzie/OnzScore --json conclusion`
`gh run view 47235326346 --repo anicethermannzie/OnzScore --json conclusion`
Depuis le VPS : `docker inspect <frontend> --format '{{.Config.Image}}'` vérifie le SHA.
Les diagnostics de staging comptaient 28 prédictions vendredi, 3 samedi et aucune dimanche.
Aucune sélection inventée ou ticket incomplet n'a été enregistré pour contourner cela.

## Correctif et livraison
Commit applicatif validé : ad8ed6d55b5fd72e272de17350a66716ff788363.
`git commit -m "fix(coupons): share the forecast budget across weekend days"`
`git push origin feature/week-ticket-alerts` ; PR https://github.com/anicethermannzie/OnzScore/pull/99.
`gh workflow run cd.yml --repo anicethermannzie/OnzScore --ref feature/week-ticket-alerts -f environment=staging -f sha=ad8ed6d55b5fd72e272de17350a66716ff788363`
Après validation humaine et accord explicite :
`gh workflow run cd.yml --repo anicethermannzie/OnzScore --ref feature/week-ticket-alerts -f environment=production -f sha=ad8ed6d55b5fd72e272de17350a66716ff788363`
`ssh deploy@<VPS> "python3 -"` applique un script Python ciblé sur le fichier
`/opt/onzscore/<environnement>/shared/backend/prediction-service/.env`, sans afficher son contenu :
seul ENABLE_COUPON_PUBLICATION=true est ajouté/remplacé, après contrôle du chemin résolu.
Budgets conservés : staging 500, production 6000. Aucune clé VAPID modifiée.

## Vérification
CI verte : https://github.com/anicethermannzie/OnzScore/actions/runs/47234026866
Staging réussi : https://github.com/anicethermannzie/OnzScore/actions/runs/47235326346
Production réussie : https://github.com/anicethermannzie/OnzScore/actions/runs/47237933515
Huit conteneurs production healthy, frontend et prédiction sur le SHA approuvé.
`curl -fsS http://127.0.0.1:8080/health` répond 200 sur le VPS.
Les routes annonces, historique et configuration push répondent 200, sans exposer les clés.
`docker exec onzscore-production-nginx-1 nginx -t` réussit.
Une première publication réelle est lancée par `docker exec -i onzscore-production-prediction-service-1 python -` :
script async initialisant DB/Redis, appelant week_ticket.publish avec délai maximal de 150 secondes,
puis affichant uniquement statut, nombre de sélections et dates : délai atteint, aucun ticket publié.
La relance planifiée reste active ; aucun ticket partiel n'a été enregistré.

## Refaire dans un lab et retour arrière
Utiliser PostgreSQL/Redis et API simulées dans un environnement isolé, sans abonné réel.
Tester neuf sélections, immutabilité, déduplication push et absence de divulgation VIP.
Pour un exercice, sélectionner uniquement staging dans le workflow et conserver les plafonds.
Retour arrière possible : redéployer le SHA précédent 8d53f95888b28bdaf3fe0a97dee3acaa4014223b
avec le même workflow et l'environnement approprié ; aucune nouvelle migration à annuler.
Le retour arrière n'a pas été exécuté. La production ne doit être modifiée qu'après accord.

## En entretien
La revue staging a révélé une consommation de quota déséquilibrée entre les jours.
J'ai réparti les candidats sans relever le plafond, puis validé la persistance sur PostgreSQL réel.
J'ai promu le SHA testé après accord, activé le planificateur et vérifié les services et endpoints.
