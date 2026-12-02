# Installation de Trivy dans la CI (2026-11-29)

## 1. Symptôme
Le contrôle « Security Scan » de la CI est rouge sur toute PR, par exemple #92. Le journal s'arrête à l'étape « Install Trivy » : `sudo: 'apt-key': command not found`. Le scan n'a donc jamais tourné.

## 2. Cause
Les étapes « Install Trivy » de `.github/workflows/ci.yml` et `.github/workflows/security.yml` ajoutaient la clé du dépôt Aqua avec `apt-key add`. Cette commande est obsolète et a été retirée des images `ubuntu-latest` récentes. Le contrôle était vert le 16-17 novembre, avec l'ancienne image. Ce n'est pas un défaut du code des PR.

## 3. Diagnostic
- Journal de l'étape : l'installation des paquets passe, puis `apt-key` est introuvable et le script s'arrête (`bash -e`).
- `develop` contient les mêmes lignes : toute nouvelle PR et tout push sur `develop` échouent pareil.
- Un autre piège existait : le dépôt était déclaré avec `$(lsb_release -sc)`, le nom de code de l'image. Un nom de code trop récent n'existe pas dans le dépôt Aqua.

## 4. Correctif
1. La clé est convertie avec `gpg --dearmor` et écrite dans `/usr/share/keyrings/trivy.gpg`.
2. Le dépôt est déclaré avec `signed-by=/usr/share/keyrings/trivy.gpg` et la suite `generic` (indépendante de la distribution), dans `/etc/apt/sources.list.d/trivy.list`.
3. Même changement dans les deux fichiers. Le reste des étapes (options de `trivy image`, `.trivyignore`) ne change pas.

## 5. Vérification
- Les deux fichiers YAML restent valides (analyse locale).
- Plus aucune commande `apt-key` dans `.github` (seul un commentaire en parle).
- **Non vérifié** : l'installation réelle de Trivy sur une machine GitHub. Seul le premier passage du contrôle « Security Scan » sur cette PR le prouve. Je n'ai pas non plus lu les résultats du scan, qui n'a jamais tourné sur #92.

## 6. À faire par toi
1. Relire la PR et attendre le contrôle « Security Scan » : il doit passer l'étape « Install Trivy ».
2. S'il échoue ailleurs (vulnérabilités trouvées, par exemple), ce sera un vrai résultat de scan, à traiter dans une autre PR.
3. Après fusion, relancer le contrôle sur les PR ouvertes (« Re-run jobs » ou un nouveau push).

## 7. En entretien
La CI cassait à cause d'une dépendance à une commande retirée de l'image du runner : la cause n'était ni dans le code applicatif ni dans les PR. J'ai remplacé la méthode obsolète par la méthode actuelle (clé dans un trousseau, dépôt signé), avec une suite indépendante de la distribution pour que la prochaine mise à jour d'image ne recasse pas l'installation.
