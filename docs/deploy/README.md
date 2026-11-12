# OnzScore — Serveur + déploiement automatique

Ce guide couvre tout pour : créer le serveur, le durcir, y faire tourner **staging et production**, et déployer
automatiquement à chaque merge avec **rollback automatique**.

## Comment ça marche

```
git push develop ──► CI verte ──► cd.yml : build 6 images ──► GHCR ──► SSH ──► serveur : staging
git push main    ──► CI verte ──► cd.yml : build 6 images ──► GHCR ──► SSH ──► serveur : production
                                                                                │
                      deploy.sh : pull → up --wait (healthchecks) → smoke test ─┤
                                     OK  → lien "current" + ✅ #rapport          │
                                     KO  → relance la version précédente + 🟠/🔴 #urgent

Utilisateurs ──► Cloudflare (DNS, HTTPS, Access) ──► tunnel cloudflared (sortant) ──► nginx local
                 onzscore.com → 127.0.0.1:8080 (prod)   ·   staging.onzscore.com → 127.0.0.1:8081
                                                          nginx : /api/* et /socket.io → services · login/session… et le reste → frontend
```

Le serveur **n'ouvre aucun port web** : seul SSH (clé uniquement + fail2ban) est ouvert.

| Fichier | Rôle |
|---|---|
| `infra/hetzner/` | Terraform : serveur, pare-feu (SSH seulement), cloud-init (durcissement, Docker, clé CD bridée) |
| `deploy/docker-compose.prod.yml` | Override serveur : neutralise le compose de dev (volumes de code, ports, noms de conteneurs), logs, limites mémoire, healthchecks, Redis avec mot de passe, nginx sur 127.0.0.1 |
| `deploy/docker-compose.images.yml` | Images GHCR taguées par SHA (le serveur ne build jamais) |
| `deploy/edge/docker-compose.yml` | Tunnel Cloudflare |
| `deploy/env/compose.env.example` | Variables par environnement (port, owner GHCR, mots de passe, secrets JWT) |
| `.github/workflows/cd.yml` | CD : build → GHCR → déploiement SSH |
| `ops/deploy/deploy.sh` | Déploiement + rollback sur le serveur |
| `ops/deploy/ci-ssh-gate.sh` | Commande forcée de la clé du CD : elle ne peut **que** déployer |
| `ops/backup/`, `ops/disk/`, `ops/cron/` | Sauvegardes R2 + test de restauration, alerte disque |
| `ops/scripts/daily-signups-report.sh` | Rapport quotidien des inscriptions sur Discord (voir [daily-signups-report.md](daily-signups-report.md)) |
| `backend/*/src/health.{js,py}` | `/health` (liveness) et `/ready` (dépendances) de chaque service |

---

## Serveur ARM64 (Hetzner CAX21)

Le serveur de production est un **Hetzner CAX21** : 4 vCPU Ampere (ARM64), 8 Go. Les serveurs ARM de Hetzner ne
sont proposés qu'en Europe (`nbg1` par défaut). Vérifie le type, le prix et la disponibilité dans la console avant
`terraform apply` : ces points n'ont pas pu être contrôlés depuis le dépôt.

**Ce que ça change**

- Le job `build` de `cd.yml` construit les 6 images en **`linux/arm64`** (`platforms: linux/arm64`, QEMU installé par
  `docker/setup-qemu-action`). Le runner GitHub est en x86 : les étapes `RUN` des Dockerfile sont **émulées**, donc
  plus lentes qu'un build natif. Le cache GHA est conservé.
- **Ces images ne démarrent pas sur un PC x86.** En local, `docker compose build` construit pour ta machine ; seules
  les images publiées sur GHCR sont en arm64. Si tu passes un jour à un serveur x86, mets
  `platforms: linux/amd64` (ou les deux) dans `cd.yml` et un `server_type` x86 dans Terraform.
- cloud-init n'a rien de propre à x86 (Docker, rclone, fail2ban viennent des dépôts Ubuntu 24.04, qui existent en
  arm64) et l'image `ubuntu-24.04` de Hetzner est choisie selon l'architecture du type de serveur.

**Ce qui a été vérifié**

| Point | Résultat |
|---|---|
| Images de base : `node:20-alpine`, `python:3.11-slim`, `nginx:alpine`, `postgres:16-alpine`, `redis:7-alpine`, `cloudflare/cloudflared` | toutes publient `linux/arm64` |
| Dépendances Python (prediction-service) | 47 paquets résolus en wheels précompilées aarch64, dont 11 natives (numpy, pydantic_core, asyncpg, uvloop, orjson…) : rien à compiler |
| Dépendances Node | aucun module natif dans les services (auth-service utilise `bcryptjs`, en JavaScript) ; le frontend a ses variantes Alpine arm64 (`@next/swc-linux-arm64-musl`, `@img/sharp-linuxmusl-arm64`) |
| Build des 6 images en arm64 | réussi ; chaque image lancée une fois sous émulation (les bibliothèques natives Python se chargent) |

**Temps de build mesurés** en local (émulation QEMU, 8 cœurs, sans cache, téléchargement des images de base compris),
un build après l'autre :

| Image | Durée |
|---|---|
| api-gateway | 10 s |
| auth-service | 2 min 02 |
| match-service | 1 min 38 |
| notification-service | 1 min 40 |
| prediction-service | 4 min 41 |
| frontend | 12 min 15 |
| **Total en série** | **≈ 22 min** |

Dans le CD les 6 builds sont une matrice qui s'exécute en parallèle : la durée du job `build` est proche de celle
du plus long, le frontend. **Elle sera probablement plus longue que sur cette machine** : un runner `ubuntu-latest`
d'un dépôt privé est plus petit que 8 cœurs (2 vCPU, 7 Go d'après la documentation GitHub, à vérifier) et un
`next build` émulé est gourmand en mémoire. Mesure le premier vrai CD. Si c'est trop lent, un runner arm64 natif
(`runs-on: ubuntu-24.04-arm`, disponibilité et coût à vérifier selon ton plan GitHub) supprime l'émulation.

## A. Dans le dépôt (avant de créer le serveur)

Ces points sont **déjà faits** dans le dépôt ; ils sont listés pour que tu saches pourquoi :

- `cd.yml` écoute le workflow nommé **`BetAction CI`** (le `name:` de `ci.yml`). Si tu renommes ce workflow,
  change aussi `workflows:` dans `cd.yml`, sinon le CD ne se déclenche plus **sans aucune erreur**.
- La matrice `build` de `cd.yml` reprend les contextes de `build-images` de `ci.yml` (la passerelle est
  `./backend/api-gateway`, publiée sous le nom d'image `onzscore-api-gateway`).
- `docker-compose.yml` est le fichier de **développement** (code monté en volume, ports publiés, `container_name`
  fixes). `deploy/docker-compose.prod.yml` retire tout cela sur le serveur : sans le retrait des `container_name`,
  staging et production se disputeraient les mêmes noms (`betaction-postgres`…) et le second déploiement échouerait.
- **La passerelle nginx sert maintenant aussi le frontend** (`location /` → `frontend:3000`). Avant, elle ne
  routait que `/api` et `/socket.io` et renvoyait 404 sur `/` : le site n'aurait pas été joignable via le tunnel.
- **Frontend** : `NEXT_PUBLIC_*` est figé au build et `frontend/.env` n'entre pas dans l'image. Le CD construit donc
  avec `NEXT_PUBLIC_API_URL=/api` et `NEXT_PUBLIC_SOCKET_URL=/` (URLs relatives → la même image sert staging et prod).
- **Redis** : le mot de passe vient de `REDIS_PASSWORD` dans `compose.env`. `docker-compose.yml` en fait un secret
  Docker (`/run/secrets/redis_password`) que Redis et les services lisent par `REDIS_PASSWORD_FILE` : il n'apparaît ni
  dans `docker inspect` ni dans les arguments du processus. L'override n'y touche pas (ne le remplace pas par un
  `--requirepass`). Le plafond `maxmemory` de l'ancien override n'existe plus : seule la limite du conteneur (384 Mo)
  protège la machine. auth-service n'utilise pas Redis.
- **Le handler Next `/api/auth/*` reste dans le chemin.** `frontend/src/app/api/auth/[...path]/route.ts` n'est pas
  un simple relais : il n'accepte que `login`, `register`, `refresh-token`, `logout`, `session`, `profile` (404 pour
  le reste), ne transmet qu'une liste fixe d'en-têtes, ne renvoie que `content-type` et `set-cookie`, et force
  `Cache-Control: no-store`. nginx envoie donc ces 6 chemins au frontend ; le reste de `/api/auth/*` (billing, webhook
  Stripe) va directement à auth-service. Le handler transmet aussi `x-forwarded-for`, sinon auth-service verrait le
  conteneur frontend comme client de tous les visiteurs et son limiteur « 10 échecs de connexion / 15 min / IP »
  deviendrait un verrou global (mesuré : un visiteur bloqué après 10 échecs de quelqu'un d'autre).
- **IP et protocole du visiteur derrière Cloudflare.** nginx lit `CF-Connecting-IP` (uniquement si son pair direct
  est une adresse privée ; le port n'est publié que sur 127.0.0.1) et transmet `X-Forwarded-Proto` tel que reçu de
  Cloudflare. Sans cela, toutes les zones de limitation et `trust proxy` verraient une seule adresse. Le cookie de
  session est `HttpOnly; Secure; SameSite=Strict` dès que `NODE_ENV` n'est pas `development` (vérifié).
- `/health` et `/ready` : montés **avant** le rate limiting. `/ready` vérifie Postgres (auth) ou Redis (les autres).
  Pour match-service, le wrapper de cache répond toujours `PONG` (il retombe sur un cache mémoire si Redis est
  tombé) : `/ready` ne l'enlève donc pas du service quand Redis est indisponible — c'est voulu.

Test local de la config. Il faut des fichiers `.env` de service (même vides) car `docker-compose.yml` les référence ;
ils sont ignorés par git :

```bash
cp deploy/env/compose.env.example /tmp/compose.env
# remplis GHCR_OWNER, REDIS_PASSWORD, POSTGRES_PASSWORD, INTERNAL_API_KEY, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET
# (n'importe quelle valeur, mais les secrets JWT doivent faire au moins 32 octets : les services refusent de démarrer sinon)
touch backend/{auth,match,prediction,notification}-service/.env
IMAGE_TAG=test docker compose -p onzscore-production --env-file /tmp/compose.env \
  -f docker-compose.yml -f deploy/docker-compose.prod.yml -f deploy/docker-compose.images.yml config --quiet && echo OK
# `OK` ne prouve pas que les surcharges s'appliquent : vérifie le rendu.
IMAGE_TAG=test docker compose -p onzscore-production --env-file /tmp/compose.env \
  -f docker-compose.yml -f deploy/docker-compose.prod.yml -f deploy/docker-compose.images.yml config \
  | grep -E "container_name|type: bind|published"      # attendu : une seule ligne "published", rien d'autre
```

## B. Clés et comptes (sur ton ordinateur)

```bash
ssh-keygen -t ed25519 -C "anicet@onzscore"                 # ta clé admin (si tu n'en as pas)
ssh-keygen -t ed25519 -f ~/.ssh/onzscore_ci -N "" -C "ci@onzscore"   # clé DÉDIÉE au CD
curl -4 ifconfig.me                                         # ton IP
```
- **Hetzner** : projet `onzscore` → token API Read & Write.
- **Cloudflare** : ajoute `onzscore.com`, puis chez **GoDaddy** remplace les nameservers par ceux donnés par Cloudflare (propagation : quelques minutes à 24 h).
- **GitHub** : un token *classic* avec seulement `read:packages` (pour que le serveur tire les images privées).

## C. Créer le serveur

```bash
cd infra/hetzner
export TF_VAR_hcloud_token="ton_token"
cp terraform.tfvars.example terraform.tfvars      # remplis admin_ip_cidrs
terraform init && terraform fmt -check && terraform validate
terraform plan -out=tfplan && terraform apply tfplan
terraform output ssh_command
```
Attends 3–4 min, puis :
```bash
ssh deploy@<IP> 'cloud-init status --wait && docker compose version && sudo ufw status'
ssh root@<IP>      # doit être REFUSÉ
ssh -i ~/.ssh/onzscore_ci deploy@<IP> whoami   # doit être REFUSÉ ("refusé. usage: deploy …")
```

## D. Préparer le serveur (une fois)

```bash
# Depuis ton ordinateur, à la racine du dépôt :
scp -r ops deploy@<IP>:/opt/onzscore/
scp deploy/edge/docker-compose.yml deploy@<IP>:/opt/onzscore/edge/
ssh deploy@<IP>
```
Puis sur le serveur :
```bash
chmod +x /opt/onzscore/ops/*/*.sh

# 1. Accès aux images privées GHCR
echo "TON_TOKEN_READ_PACKAGES" | docker login ghcr.io -u TON_COMPTE_GITHUB --password-stdin

# 2. Variables par environnement (secrets générés, différents pour staging et production)
for e in production staging; do
  cat > /opt/onzscore/$e/compose.env <<EOF
GHCR_OWNER=ton-compte-github
NGINX_HOST_PORT=$([ $e = production ] && echo 8080 || echo 8081)
REDIS_PASSWORD=$(openssl rand -hex 32)
POSTGRES_USER=onzscore
POSTGRES_PASSWORD=$(openssl rand -hex 24)
POSTGRES_DB=onzscore
JWT_ACCESS_SECRET=$(openssl rand -hex 48)
JWT_REFRESH_SECRET=$(openssl rand -hex 48)
INTERNAL_API_KEY=$(openssl rand -hex 32)
ENABLE_LIVE_POLLING=$([ $e = production ] && echo true || echo false)
ENABLE_TODAY_MATCHES_CRON=$([ $e = production ] && echo true || echo false)
EOF
  chmod 600 /opt/onzscore/$e/compose.env
done

# 3. Fichiers secrets des services : mêmes chemins que dans le dépôt, sous shared/
#    /opt/onzscore/<env>/shared/backend/auth-service/.env
#    /opt/onzscore/<env>/shared/backend/match-service/.env
#    /opt/onzscore/<env>/shared/backend/prediction-service/.env
#    /opt/onzscore/<env>/shared/backend/notification-service/.env
#    (pas de .env pour le frontend en production.)
#    Règles à respecter :
#      - auth-service/.env : DB_USER, DB_PASSWORD, DB_NAME = POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB
#        du compose.env de CET environnement.
#      - les secrets JWT ne vont PAS dans ces fichiers : ils viennent de compose.env (même valeur pour tous les services).
#      - CORS_ORIGIN / FRONTEND_URL = https://onzscore.com (production) ou https://staging.onzscore.com.
#      - Staging : clés Stripe TEST + autre base. Production : clés Stripe TEST aussi jusqu'au vrai lancement.
mkdir -p /opt/onzscore/{production,staging}/shared/backend/{auth,match,prediction,notification}-service
nano /opt/onzscore/production/shared/backend/auth-service/.env   # etc. pour chaque service
chmod -R go-rwx /opt/onzscore/*/shared

# 4. Ops : notifications, sauvegardes, cron
cp /opt/onzscore/ops/ops.env.example /opt/onzscore/ops.env && chmod 600 /opt/onzscore/ops.env
nano /opt/onzscore/ops.env                      # webhooks Discord
rclone config create r2 s3 provider=Cloudflare access_key_id=XXX secret_access_key=YYY \
  endpoint=https://<ACCOUNT_ID>.r2.cloudflarestorage.com acl=private
crontab /opt/onzscore/ops/cron/onzscore.cron
```

## E. Tunnel Cloudflare

1. Cloudflare → **Zero Trust → Networks → Tunnels → Create a tunnel** (type Cloudflared), nom `onzscore`. Copie le **token**.
2. Sur le serveur :
   ```bash
   echo "CLOUDFLARE_TUNNEL_TOKEN=<token>" > /opt/onzscore/edge/.env && chmod 600 /opt/onzscore/edge/.env
   cd /opt/onzscore/edge && docker compose up -d && docker compose logs --tail 20
   ```
3. Dans le tunnel → **Public Hostnames** :
   - `onzscore.com` → `http://localhost:8080`
   - `staging.onzscore.com` → `http://localhost:8081`

   **Ne mets pas `www.onzscore.com` dans le tunnel.** Le contrôle anti-CSRF d'auth-service
   (`utils/sessionCookie.js`) compare l'en-tête `Origin` à **une seule** valeur (`CORS_ORIGIN`) : une connexion depuis
   `https://www.onzscore.com` reçoit `403 Invalid request origin` (vérifié). Crée plutôt une règle de redirection
   Cloudflare (Rules → Redirect Rules) de `www.onzscore.com` vers `https://onzscore.com`.
4. **Zero Trust → Access → Applications** : protège `staging.onzscore.com` (et `onzscore.com` pendant la bêta fermée) avec une politique « e-mails autorisés ».

## F. Secrets GitHub et premier déploiement

Dans le dépôt → **Settings → Secrets and variables → Actions → New repository secret** :

| Secret | Valeur |
|---|---|
| `DEPLOY_HOST` | IP du serveur |
| `DEPLOY_SSH_KEY` | contenu de `~/.ssh/onzscore_ci` (la clé **privée** du CD) |
| `DEPLOY_KNOWN_HOSTS` | sortie de `ssh-keyscan -t ed25519 <IP>` |

> **Le CD automatique ne démarre qu'après le merge de `cd.yml` sur `main`.** GitHub exécute les workflows
> `workflow_run` depuis la branche par défaut (`main`) : tant que le fichier n'y est pas, un merge dans `develop`
> ne déclenche rien, et il n'y a aucune erreur pour te le dire. Le bouton « Run workflow » (déploiement manuel)
> suit la même règle. Le premier merge de `cd.yml` dans `main` ne déploie lui-même rien : fais ensuite un petit
> merge dans `develop` (staging) pour vérifier.

Puis : merge une PR dans `develop` → la CI passe → `cd` se lance → message ✅ dans `#rapport` → ouvre `https://staging.onzscore.com`.

**Tester le rollback (à faire une fois, c'est ta meilleure démo en entretien)** : sur une branche, casse volontairement `/ready` (ex. `return res.status(503)`), merge dans `develop` → le déploiement échoue, le serveur revient seul à la version d'avant, alerte 🟠 dans `#urgent`. Annule ensuite le changement.

**Redéployer / revenir à une version précise** : Actions → `cd` → *Run workflow* → environnement + SHA.

## Sécurité : ce qui est en place

- Aucun port web ouvert ; IP d'origine cachée derrière Cloudflare.
- SSH : clé uniquement, pas de root, fail2ban. La clé du CD ne peut lancer **que** `deploy <env> <sha>` (testé : toute autre commande est refusée).
- Secrets uniquement sur le serveur (`shared/`, `compose.env`), jamais dans le bundle ni dans git.
- Staging et prod isolés : projets compose, bases, volumes et mots de passe Redis distincts.

## Limites connues

- **Pas de CSP complète sur le site.** La passerelle envoyait `Content-Security-Policy: default-src 'none'` sur toutes
  les réponses (correct pour une API, mais cela aurait vidé chaque page). La route du frontend envoie seulement
  `frame-ancestors 'none'` + `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`. La CSP complète
  (Next.js demande un nonce pour ses scripts inline) est décrite dans [csp-todo.md](../security/csp-todo.md) et
  doit être faite avant le lancement public.
- **Pas de rate limit nginx sur les pages** (un chargement de page déclenche beaucoup de requêtes statiques) ;
  Cloudflare est en frontal. Les routes `/api/*` gardent leurs limites.
- **Un seul serveur** : staging et production partagent la machine (limites mémoire par service posées).

## Limite du plan GitHub gratuit (dépôt privé)

Sur un dépôt privé avec GitHub Free, la **protection de branche** et les **environnements** (approbation avant prod) ne sont pas disponibles. Ici, la garde est : *la prod ne se déploie que si la CI est verte sur `main`*. Pour bloquer aussi les push directs sur `main`, il faut GitHub Pro.

## Prochaine étape

Comptes de test (seed) + tests E2E Playwright sur staging, bloquants avant la prod — il faut le schéma de la base (`pg_dump --schema-only`).
