# Codes e-mail : routes de la passerelle et journal d'envoi (2026-11-13)

## 1. Symptôme
Les nouvelles routes `POST /api/auth/verify-code` et `/api/auth/resend-code` posent des cookies (session, appareil mémorisé) et déclenchent un e-mail. Observé sur l'ancienne passerelle :
- `verify-code` n'était pas dans la liste du gestionnaire Next : une route non listée répond `HTTP 404` avec un corps vide (vérifié sur le build, `/api/auth/not-listed`).
- Sur l'ancienne config nginx, ces routes allaient directement à auth-service (zone `auth`, 1 req/s). Après 5 essais : `429 {"error":"Too many attempts. Please wait 15 minutes and try again."}`, la réponse d'auth-service et non celle de nginx.

## 2. Cause
La passerelle choisit la route par chemin. Login et register sont des chemins exacts qui passent par le gestionnaire Next (filtre d'en-têtes, `Cache-Control: no-store`) avec la zone stricte `credentials` (10 req/min). Une route neuve tombe dans `location /api/auth/` : sans filtre Next et avec la limite large. Le gestionnaire ne renvoyait en plus qu'un seul `set-cookie` (les deux cookies auraient été collés en un).

## 3. Diagnostic
- `nginx -t` dans un conteneur jetable : « syntax is ok ». **Faux départ** : Git Bash avait déformé mes chemins de montage (`C:/Program Files/Git/etc/nginx`), donc nginx lisait la config intégrée à l'image. Preuve : `docker exec gw-nginx grep -c verify-code /etc/nginx/nginx.conf` renvoyait 0 pour la nouvelle config.
- Avec `MSYS_NO_PATHCONV=1`, la comparaison ancienne/nouvelle config (deux passerelles jetables, upstreams en `socat` vers mes serveurs locaux) a montré : `verify-code` « direct auth-service » avant, « Next handler » après (marqueur : en-tête `vary: rsc`).

## 4. Correctif (dans l'ordre)
1. `backend/api-gateway/nginx.conf` : `location ~ ^/api/auth/(verify-code|resend-code)$` avec `limit_req zone=credentials burst=5 nodelay`, proxy vers `frontend_app`, avant le bloc `refresh-token|logout|session|profile`.
2. `backend/api-gateway/conf.d/rate-limiting.conf` : commentaires de la zone `credentials` mis à jour.
3. `frontend/src/app/api/auth/[...path]/route.ts` : chemins autorisés (`verify-code`, `resend-code`, `sessions`, `sessions/<uuid>`), en-tête `user-agent` transmis, `Set-Cookie` ajoutés un par un (`getSetCookie()`), `x-session-end` transmis.
4. `backend/auth-service/src/services/mailer.js` : un seul module d'envoi ; en production un échec SES écrit une ligne `E-mail send failed` avec `cause`, `hint`, `errorName`, sans adresse ni code.

## 5. Vérification
- Config chargée : `docker exec <gw> grep -c verify-code /etc/nginx/nginx.conf` = 1, puis `nginx -t` avec les vrais fichiers montés : OK.
- Rafale de 15 `POST /api/auth/verify-code` sur la nouvelle config : 5 réponses `400` d'auth-service (corps vide refusé), puis `429 {"error":"Too Many Requests","message":"Rate limit exceeded. Please slow down."}`, la réponse de nginx.
- Parcours navigateur complet (inscription, code, nouvel appareil, 3e session, déconnexion) : 23 contrôles sur 23.

## 6. Refaire soi-même
1. `docker network create t` ; deux conteneurs `alpine/socat` aliasés `frontend` (vers le `next dev`) et `auth-service`, plus un conteneur factice aliasé `match-service`, `prediction-service`, `notification-service`.
2. `MSYS_NO_PATHCONV=1 docker run -d --network t -p 8088:80 -v <chemin absolu>/nginx.conf:/etc/nginx/nginx.conf:ro -v <chemin absolu>/conf.d:/etc/nginx/conf.d:ro <image nginx de la passerelle>`.
3. Envoyer 15 POST rapides sur `http://127.0.0.1:8088/api/auth/verify-code` (en-têtes `Origin`, `X-Requested-With: BetAction`) et lire les codes et les corps.

## 7. En entretien
Les nouvelles routes de code passaient à côté du filtre et de la limite stricte de la passerelle, parce que nginx route par chemin exact et que le gestionnaire Next n'acceptait que sa liste. J'ai ajouté une règle nginx avec la zone `credentials` et élargi la liste du gestionnaire, en gérant deux `Set-Cookie`. Mon premier test de configuration était faux (chemins déformés par Git Bash) : j'ai prouvé la bonne config avec un `grep` dans le conteneur.

**Non vérifié** : staging et production (Cloudflare Access, ALB devant nginx), envoi réel par SES (testé avec SES simulé), en-tête `X-Forwarded-For` réel derrière Cloudflare.
