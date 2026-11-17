# Instructions pour les agents (Claude Code, Codex, Antigravity…)

Ce fichier complète `CLAUDE.md`. Les règles ci-dessous sont **permanentes**.

## Fiche de reprise pour chaque tâche DevOps

À la fin de chaque tâche DevOps, crée une fiche dans `docs/runbooks/AAAA-MM-JJ-sujet.md` et donne son chemin dans ton rapport.

**Est DevOps** tout ce qui touche à : CI/CD, Docker, déploiement, serveur, DNS, Cloudflare, secrets et variables d'environnement,
sauvegardes, surveillance, failles d'images, configuration de sécurité de l'infrastructure.
**Pour le design, le frontend et la logique métier : pas de fiche.**

La fiche fait **60 lignes au maximum**, en français, avec ces rubriques :

1. **Symptôme** : ce qu'on voyait, avec le message d'erreur exact.
2. **Cause** : pourquoi ça arrivait, en deux ou trois phrases simples.
3. **Diagnostic** : les commandes lancées pour trouver, et ce que leur sortie a montré.
4. **Correctif** : les commandes et les fichiers modifiés, dans l'ordre.
5. **Vérification** : comment on sait que c'est réglé.
6. **Refaire soi-même** : les étapes pour reproduire le correctif à la main.
7. **En entretien** : trois phrases pour raconter l'incident (symptôme, cause, correctif).

Aucun secret dans la fiche. N'invente rien : si une étape n'a pas été vérifiée, écris-le.
