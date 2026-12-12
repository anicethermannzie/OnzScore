# Budget API : réduire les appels inutiles

Incident : budget interne 6000/6000 sur 24 h glissantes, analyses bloquées par 429. Diagnostic initial : [audit](2026-12-05-analysis-budget.md). Polling live global de 30 s et calendrier de 5 min : jusqu'à 3168 appels/j avant analyses ; lots répétés et caches séparés ajoutent de la consommation.

Correctifs : live limité aux ligues OnzScore, cadence active d'une minute (1440 appels/j maximum pour ce job, hors démarrage) et cadence inactive de cinq minutes. Les données calendriers/live alimentent les lectures individuelles, cache de 30 s en jeu, cinq minutes maximum avant match et borné par le coup d'envoi. Les cotes sont partagées cinq minutes. Analyse avant match : jusqu'à six heures, bornée par le coup d'envoi ; une analyse complète remplit aussi le résumé 1X2. Filtrage VIP et ledger de résultats conservés. Aucun quota augmenté ou réinitialisé.

Référence fournisseur : https://www.api-football.com/documentation_v3 (live accepte les IDs de ligues ; recommandation d'un appel/minute en jeu).

Vérifications locales réellement exécutées depuis les dossiers indiqués :
```powershell
# backend/match-service : dépendances partagées avec le service du workspace
node node_modules/jest/bin/jest.js --runInBand --forceExit --silent
node node_modules/eslint/bin/eslint.js src/
# backend/prediction-service : interpréteur du venv local existant
<venv>/Scripts/python.exe -m pytest -q
<venv>/Scripts/python.exe -m ruff check src tests/test_prediction_cache_efficiency.py
```
Résultats avant publication : 142 tests matchs et 283 tests Python réussis (18 tests DB ignorés localement faute de DB ; la CI doit les exécuter). Un scénario supplémentaire borne le cache source au coup d'envoi. TypeScript/UI inchangés par cette optimisation ; la branche inclut le faux paywall de PR 102. Lab vingt fiches depuis un calendrier : un appel fournisseur au lieu de 21 ; bénéfice mesuré en test, pas encore en production.

Publication et staging : à compléter après exécution. Production : validation humaine après staging obligatoire.
Retour arrière pertinent : redéployer 0be4f0967ccfe65a1cf3a55ec5bb4ea4e3be2381 dans l'environnement concerné via workflow cd (non exécuté).
Lab sans production : mocks fournisseur et Redis des tests, horloge contrôlée, vingt lecteurs du même calendrier ; vérifier un appel puis expiration des snapshots et des analyses au coup d'envoi. Utiliser une clé de test et un budget séparé si essai réel ; ne pas effacer le compteur production.
