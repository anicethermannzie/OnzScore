# Revue visuelle — ballon 11 et démarrage OnzScore

Références : logo vert/blanc en relief explicitement choisi par le propriétaire,
et composition de démarrage avec stade de nuit. Le logo plat proposé avant ce
choix a été remplacé. Le ballon choisi est conservé : recadrage et tailles,
sans modification du 11 ni de la courbe à trois points.

Vérifications locales :

- Écran mobile 390 × 844 : ballon centré, OnzScore blanc/vert, texte lisible,
  stade, éclairage et ligne de terrain présents ; aucune marque concurrente
  ni barre système dessinée dans l'application.
- Largeurs 320, 390, 768 et 1 440 : pas de débordement horizontal.
- Démarrage : état `pending` pendant l'initialisation, puis `done` après sa
  résolution ; aucun délai artificiel ajouté. Mouvement réduit conservé.
- En-têtes, authentification, menu, écran de lancement et icônes utilisent
  la même identité. Icônes normales, maskable, Apple et favicon régénérés.
- Huit captures de présentation FR/EN renouvelées avec le logo choisi.
- Noms d'assets et cache du service worker actualisés pour éviter l'ancien logo.
- Blocage Next Image sur les query strings corrigé par des noms de fichiers dédiés.

Le rendu a été inspecté dans le navigateur local, pas uniquement par HTTP.
Staging et production ne sont pas déclarés validés par cette revue locale.

final result: passed
