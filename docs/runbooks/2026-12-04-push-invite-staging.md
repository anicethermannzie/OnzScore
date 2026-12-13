# Invitation aux alertes
## Symptôme
Test sessionValidationLoad expiré en CI.
## Cause
Fenêtre de 20 ms et horloge réelle sur un runner retardé.
## Diagnostic
`gh run view 47373952220 --log-failed`.
## Correctif
Horloge Jest contrôlée pour le scénario de saturation.
## Vérification
Quatre tests ciblés passent ; suivi dans [le lab](../devops-lab/2026-12-04-push-invite-staging.md).
## Refaire soi-même
Suivre le lab avec des dépendances locales et un environnement isolé ; staging avant validation humaine.
## En entretien
Un test de file d'attente dépendait de la charge du runner. L'horloge contrôlée rend son scénario déterministe. Le code applicatif reste inchangé.
