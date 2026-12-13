# Valider le filtre sur staging
## Symptôme
Budget staging épuisé et cache vide malgré 56 snapshots enregistrés.
## Cause
Expiration du cache ; le budget empêche un nouveau calcul.
## Diagnostic
Lecture seule du ledger et nombre de clés Redis ; CI réussie.
## Correctif
Déployer le filtre et remettre en cache seulement les snapshots manquants validés.
## Vérification
112 clés restaurées ; commandes et déploiement dans [le lab](../devops-lab/2026-12-05-probability-filter-staging.md).
## Refaire soi-même
Dry-run puis SET NX borné sur un environnement de test ; aucun compteur production à effacer.
## En entretien
Une validation fonctionnelle était bloquée par les données staging. Les snapshots enregistrés ont permis de la préparer sans nouvel appel fournisseur. La récupération ne modifie pas les résultats d'origine.
