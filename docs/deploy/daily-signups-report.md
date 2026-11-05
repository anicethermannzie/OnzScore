# Rapport quotidien des inscriptions (Discord)

Chaque jour à **8h, heure de New York**, un message arrive dans un salon Discord :

```
📊 OnzScore — inscriptions du 2026-11-05
Comptes : 11 au total (+5 sur 24 h)
VIP : 5 au total (+2 sur 24 h)
Nouveaux pseudos : `carol`, `bob`, `alice`
```

Jamais d'e-mail ni d'autre donnée personnelle : seulement des compteurs et les pseudos (username) des comptes créés dans les dernières 24 h.

| Fichier | Rôle |
|---|---|
| `ops/scripts/daily-signups-report.sh` | Le script (lit la base en lecture seule, poste sur Discord) |
| `ops/report.env.example` | Modèle du fichier secret `/opt/onzscore/ops/report.env` |
| `ops/cron/onzscore.cron` | Contient la ligne cron (rien n'est installé tant que tu n'as pas lancé `crontab`) |

## Ce que le script compte

- **Comptes** : lignes de `users`. **Nouveaux** : créés depuis 24 h.
- **VIP** : même règle que l'application, `users.plan = 'vip'` **ou** un pass non révoqué et non expiré (Mobile Money, carte, parrainage). L'essai gratuit de 3 jours n'est **pas** compté.
- **Nouveau VIP** : compte actuellement VIP dont le **premier** octroi (abonnement hors `incomplete`, ou pass) date de moins de 24 h. Un renouvellement n'est pas un nouveau VIP.

## Installation (à faire à la main sur le VPS, une seule fois)

Rien de tout cela n'est fait par le déploiement : `ops/` est copié à la main (`scp -r ops …`).

```bash
# 1. Depuis ton ordinateur, à la racine du dépôt : copier le script et le modèle
scp -r ops/scripts ops/report.env.example deploy@<IP>:/opt/onzscore/ops/
ssh deploy@<IP>
chmod +x /opt/onzscore/ops/scripts/daily-signups-report.sh

# 2. Le secret : l'URL du webhook Discord (Paramètres du salon > Intégrations > Webhooks)
install -m 600 /dev/null /opt/onzscore/ops/report.env
nano /opt/onzscore/ops/report.env          # une ligne : DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/ID/TOKEN
stat -c %a /opt/onzscore/ops/report.env    # doit afficher 600

# 3. Test à blanc : lit la base, AFFICHE le message, n'envoie rien, n'écrit rien
/opt/onzscore/ops/scripts/daily-signups-report.sh --dry-run

# 4. Test réel : envoie sur Discord et marque la journée (date New York) comme « déjà envoyée »
/opt/onzscore/ops/scripts/daily-signups-report.sh

# 5. Cron (utilisateur deploy). Vérifie d'abord ce qui est déjà installé :
crontab -l
( crontab -l; echo '0 12,13 * * * /opt/onzscore/ops/scripts/daily-signups-report.sh --at-ny-hour 8 >> /var/log/onzscore/daily-signups-report.log 2>&1' ) | crontab -
```

> Ne lance pas `crontab /opt/onzscore/ops/cron/onzscore.cron` sans comparer avant (`crontab -l | diff - /opt/onzscore/ops/cron/onzscore.cron`) : cette commande **remplace** tout le crontab par le contenu du fichier.

**Pourquoi deux heures (12 et 13 UTC) ?** Cron tourne en UTC. 8h à New York, c'est 12:00 UTC l'été et 13:00 UTC l'hiver. Le script reçoit `--at-ny-hour 8` et ne fait rien (code 0, sans bruit) quand l'heure à New York n'est pas 8 : un seul des deux passages envoie, toute l'année, sans réglage au changement d'heure.

Prérequis : `docker` (utilisateur `deploy` dans le groupe docker), `curl`, `jq` (déjà utilisés par les sauvegardes et `notify.sh`) et `flock` (paquet `util-linux`, présent par défaut sur Debian/Ubuntu ; le script le vérifie au démarrage). Le dossier `/var/log/onzscore` doit être inscriptible par `deploy` (les autres jobs y écrivent déjà leurs logs).

**Attention au test réel de l'étape 4** : il compte comme l'envoi du jour. Fait avant 8h (New York), il empêche le cron de 8h d'envoyer le même jour. Pour que le cron envoie quand même demain comme prévu, il n'y a rien à faire ; pour qu'il envoie aujourd'hui, supprime le marqueur : `rm /var/log/onzscore/daily-signups-report.*.sent`.

## Si ça échoue

Le script ne ment jamais : il sort avec un code non nul et un message clair dans `/var/log/onzscore/daily-signups-report.log`.

| Code | Sens | Que faire |
|---|---|---|
| 2 | Configuration : `report.env` absent, droits ≠ 600/400, URL absente ou qui n'est pas un webhook Discord, dossier d'état non inscriptible, commande manquante, ou autre exécution en cours | Lire le message, corriger |
| 3 | Base injoignable (conteneur arrêté, nom différent) ou réponse inattendue | `docker ps`, ou `PG_CONTAINER=<nom> …` |
| 4 | Discord injoignable ou refus (webhook supprimé : erreur 404) | Recréer le webhook, mettre à jour `report.env` |

Un échec n'écrit aucune trace « envoyé » : relancer le script suffit.

## Pas de doublon

- Après un envoi réussi, le script crée `/var/log/onzscore/daily-signups-report.<date New York>.sent`. Relancé le même jour, il répond « déjà envoyé » et ne poste rien. Les marqueurs de plus de 14 jours sont nettoyés.
- Pour renvoyer volontairement : `daily-signups-report.sh --force`.
- Deux exécutions simultanées sont bloquées par un verrou.
- Limite connue : si la machine s'arrêtait pile entre la réponse de Discord et l'écriture du marqueur, un nouvel essai posterait une seconde fois. Quelques millisecondes de fenêtre, acceptées.

## Sécurité

- **Aucun mot de passe de base dans le script** : `psql` s'exécute *dans* le conteneur et lit `POSTGRES_USER`/`POSTGRES_DB` de son environnement (comme `backup-postgres.sh`). Session en lecture seule (`default_transaction_read_only` + transaction `READ ONLY`).
- **Le webhook est un secret** (quiconque l'a peut poster dans le salon). Il vit uniquement dans `/opt/onzscore/ops/report.env` (600, ignoré par git). Le script refuse de le lire si le fichier est lisible par d'autres, ne l'affiche jamais, et ne le passe pas en argument de commande (donc absent de `ps`). Il refuse aussi une URL qui n'est pas un webhook Discord.
- `report.env` est dans `/opt/onzscore/ops/` : un `scp -r ops` ne l'écrase pas, mais un `rsync --delete` le supprimerait. Si tu changes de méthode de copie, exclus ce fichier.
- Si le webhook fuite : Discord > Intégrations > Webhooks > supprimer et recréer, puis mettre à jour `report.env`.
- Les pseudos sont nettoyés (seuls `A-Za-z0-9_.-` sont gardés) et le message interdit toute mention (`@everyone`…).
- `--dry-run` affiche les pseudos dans ton terminal ; le terminal et l'historique shell sont les seuls endroits concernés.

## Désinstaller

`crontab -e` (supprimer la ligne), puis `rm /opt/onzscore/ops/report.env /opt/onzscore/ops/scripts/daily-signups-report.sh`.
