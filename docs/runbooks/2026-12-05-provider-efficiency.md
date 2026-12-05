# Économiser le budget de données
## Symptôme
Analyses bloquées par 429, compteur interne 6000/6000.
## Cause
Live mondial toutes les 30 secondes et calculs répétés avec caches peu partagés.
## Diagnostic
Journaux et compteurs du [diagnostic](../devops-lab/2026-12-05-analysis-budget.md).
## Correctif
Live ciblé une minute ; snapshots partagés ; résumé réutilisé ; cache d'analyse borné au coup d'envoi.
Hotfix approuvé et installé en production ; 174 analyses déjà enregistrées remises en cache via l'outil de maintenance, sans appel fournisseur.
## Vérification
Tests, commandes et preuves de déploiement dans [le lab](../devops-lab/2026-12-05-provider-efficiency.md).
## Refaire soi-même
Reproduire avec mocks fournisseur/Redis, CI puis staging. Ne pas toucher aux compteurs production.
## En entretien
Le trafic de fond consommait une part majeure du budget. Nous avons réduit sa fréquence et mutualisé les données. Les tests bornent la fraîcheur et protègent les résultats après coup d'envoi.
