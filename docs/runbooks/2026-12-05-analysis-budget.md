# Analyses et budget de données
## Symptôme
Analyses indisponibles malgré VIP ; services healthy.
## Cause
Budget interne API-Football épuisé : 6000/6000 sur 24 heures glissantes, réponses 429.
## Diagnostic
Consulter les journaux match-service et prediction-service ; commandes dans [le lab](../devops-lab/2026-12-05-analysis-budget.md).
## Correctif
Aucun changement serveur. Faux paywall traité séparément en PR 102 ; consommation à auditer.
## Vérification
429 et compteur constatés dans les journaux ; code de fenêtre glissante lu.
## Refaire soi-même
Consulter le lab ; ne pas réinitialiser le budget pour contourner la limite.
## En entretien
La santé des conteneurs ne garantissait pas la disponibilité métier. Les analyses dépendaient de données bloquées par un quota interne. Les journaux ont permis de distinguer ce blocage du défaut d'affichage VIP.
