# Backfill de nuit et base dédiée aux données du modèle (2026-11-16)

## 1. Symptôme
Le modèle de prédiction n'a ni historique de xG, tirs, compositions, blessures ni cotes pour s'entraîner. L'API ne garde les cotes que 7 jours : sans collecte quotidienne, cet historique est perdu. Il ne fallait ni charger la production, ni toucher au conteneur `prediction-service`, ni dépasser le quota API-Football partagé.

## 2. Cause
Les données utiles n'étaient pas stockées (le registre ne garde que les prédictions publiées). Un backfill de 5 ligues × 3 saisons coûte environ 10 500 appels (1 par ligue-saison pour matchs et blessures, 2 par match terminé pour statistiques et compositions), soit 4 à 5 nuits à un tiers de 7 500 appels par jour.

## 3. Diagnostic
- Mesuré avec la vraie clé (une vingtaine d'appels) : xG présent en Liga 2024 et Bundesliga 2023 ; blessures d'une ligue-saison en 1 appel (3 168 lignes) ; cotes d'une ligue pour une date en 1 appel (7 matchs, 10 bookmakers).
- `/status` n'a pas bougé sur une dizaine d'appels : il retarde. Le gouverneur prend donc le plus pessimiste de trois sources (`/status` + nos appels, en-tête `x-ratelimit-requests-remaining`, compteur `md_api_usage`) et refuse de démarrer s'il ne peut pas lire le quota.
- Pas de classements : l'API ne renvoie que le tableau actuel, qui contiendrait le futur d'un match passé. Ils se recalculent depuis `md_fixtures`.

## 4. Correctif
1. `backend/model-data/` : job Python séparé (image `onzscore-model-data`, utilisateur non-root, système de fichiers en lecture seule).
2. `deploy/docker-compose.model-data.yml` (opt-in) : `model-db` (Postgres 16 dédié, volume propre, réseau interne sans internet, 512 Mo) et `model-data` (256 Mo). Rien n'est ajouté aux fichiers de la production.
3. Garde-fous : plafond `limit_day/3` (2 500) ; 100 appels réservés aux cotes ; arrêt si le compte atteint 80 % ; jamais de passage de minuit UTC ; fenêtre 01:00-05:00 UTC ; 15 appels/min. Reprise le lendemain, sans refaire une tâche terminée (tâche et données validées dans la même transaction).
4. Cotes : contrainte SQL `captured_at < kickoff` (aucune fuite), usage interne au modèle, jamais affichées.
5. `sql/ledger_readonly_role.sql` : rôle `onz_model_ro`, SELECT sur `prediction_ledger` et `ticket_ledger` uniquement, 2 connexions max.

## 5. Vérification
- 48 tests sur vrai Postgres (plafond, réserve, 80 %, 429, reprise, idempotence, rôle lecture seule testé sur les vraies tables du registre).
- Passage réel en conteneur : 12 appels puis 6 (reprise sans doublon), puis 7 appels de cotes : 90 cotes (9 matchs × 10 bookmakers), toutes avant le coup d'envoi.

## 6. À faire par toi (staging)
1. Rôle lecture seule, sur la base applicative, avec un mot de passe que tu génères : `psql "<connexion propriétaire>" -v ro_password="$(openssl rand -hex 24)" -f backend/model-data/sql/ledger_readonly_role.sql`. Je n'y ai pas accès.
2. `compose.env` : ajouter `MODEL_DB_PASSWORD` (`openssl rand -hex 24`). Créer `backend/model-data/.env` (modèle : `.env.example`) avec `RAPID_API_KEY` et, si le rôle existe, `LEDGER_DATABASE_URL`.
3. Déployer (`gh workflow run cd.yml -f environment=staging -f sha=<sha>`), puis `docker compose ... -f deploy/docker-compose.model-data.yml up -d model-db model-data`.
4. Suivre : `docker compose ... exec model-data python -m model_data status` (avancement, appels du jour, dernier arrêt).
5. Arrêt : `docker compose ... stop model-data`. Les données restent dans le volume `model_db_data`.

## 7. En entretien
J'ai isolé la collecte dans son propre conteneur et sa propre base, avec un gouverneur de quota qui échoue de façon sûre : trois sources de mesure, la plus pessimiste gagne, et pas de démarrage sans lecture du quota. La reprise repose sur une liste de tâches idempotente. Un test sur les vraies tables prouve que le rôle ne lit que le registre.

**Non vérifié** : staging réel (réseau entre `model-data` et le Postgres de production pour `sync-ledger`), un backfill complet de 5 nuits, le comportement du quota partagé aux heures de pointe, la taille finale de la base (estimation : quelques centaines de Mo).
