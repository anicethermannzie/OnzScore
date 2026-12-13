# Validation du calendrier staging

## Symptôme
CI : authAttemptModel attend une requête et en reçoit deux.
## Cause
Nettoyage probabiliste non contrôlé par le test.
## Diagnostic
`gh run view 47250133387 --log-failed`.
## Correctif
Aléatoire fixé dans le test ; branche de nettoyage couverte séparément.
## Vérification
Huit tests ciblés réussis ; suivi dans [le lab](../devops-lab/2026-12-03-team-schedule-staging.md).
## Refaire soi-même
Suivre les commandes et limites du lab ; staging uniquement avant validation du propriétaire.
## En entretien
Un nettoyage aléatoire rendait la CI instable. Le test contrôle désormais ce hasard. Le comportement applicatif reste inchangé.
