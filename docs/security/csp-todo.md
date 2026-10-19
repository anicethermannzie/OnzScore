# CSP complète : à faire avant le lancement public

## État actuel

La route du frontend dans la passerelle nginx (`location /`, [nginx.conf](../../backend/api-gateway/nginx.conf))
n'envoie **pas** de vraie CSP. Elle envoie seulement :

| En-tête | Valeur |
|---|---|
| `X-Frame-Options` | `DENY` |
| `Content-Security-Policy` | `frame-ancestors 'none'` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `geolocation=(), microphone=(), camera=()` |

Pourquoi pas plus : la passerelle envoyait `default-src 'none'` sur toutes ses réponses (correct pour une API),
ce qui aurait vidé chaque page. Une CSP restrictive sur un site Next.js demande de gérer les scripts inline
(voir ci-dessous) : c'est un chantier à part, à faire en `Report-Only` sur staging d'abord.

Les routes `/api/*` et `/socket.io/` gardent `default-src 'none'` + CORS : elles ne servent pas de pages.

## Ce qui a été mesuré, et ce qui est déduit

**Mesuré** sur la page d'accueil servie par l'image de production (frontend de `develop`, visiteur anonyme) :

- 2 balises `<script>` **inline** (amorçage des données de Next.js) ; 17 `<script src>` tous en même origine.
- 0 bloc `<style>` et 0 attribut `style=""` dans le HTML de cette page.
- Polices servies par le site lui-même (`/_next/static/media/*.woff2`) : `next/font/google` les télécharge au build.
- Un seul lien absolu externe : `https://zahtech.org` (un lien cliquable, pas une ressource chargée).

**Déduit du code** (non mesuré dans le navigateur) :

- Les images passent par `next/image` (9 fichiers, aucun `<img>` brut, aucun `unoptimized`) : l'optimiseur de Next
  les récupère côté serveur chez `media.api-sports.io`, `media-2.api-sports.io` et `media-3.api-sports.io`
  (voir `remotePatterns` dans `next.config.mjs`) et le navigateur les reçoit depuis `/_next/image`, donc depuis le site.
- Stripe : l'abonnement redirige tout l'écran vers `data.url` (`window.location.href` dans
  `src/stores/subscriptionStore.ts`, vers `checkout.stripe.com` et `billing.stripe.com`). Aucun Stripe.js, aucun iframe,
  aucun formulaire qui poste vers Stripe.
- L'API est appelée en URL relative (`/api`) et le websocket en même origine (`/`), voir `NEXT_PUBLIC_*` dans `cd.yml`.
- Pas de service worker ni de push sur `develop`. D'autres branches en ajoutent (`sw.js`, `manifest.ts`) :
  voir « Si ces fonctionnalités arrivent » plus bas.

**À mesurer avant de figer la politique** : les autres pages (profil, billing, picks, détail d'un match), car le
HTML d'accueil ne prouve pas qu'elles n'ont pas de `style=""` côté serveur ni d'autres ressources.

## Politique cible (point de départ, à valider en Report-Only)

```
default-src 'self';
script-src  'self' 'nonce-<par requête>';
style-src   'self' 'unsafe-inline';
img-src     'self' data: blob:;
font-src    'self';
connect-src 'self' wss://onzscore.com wss://staging.onzscore.com;
frame-src   'none';
object-src  'none';
base-uri    'self';
form-action 'self';
frame-ancestors 'none';
upgrade-insecure-requests
```

### Domaines nécessaires, directive par directive

| Besoin | Directive | Valeur | Statut |
|---|---|---|---|
| Scripts et CSS de Next.js | `script-src`, `style-src` | `'self'` | mesuré |
| Scripts inline d'amorçage Next.js | `script-src` | nonce par requête (voir plus bas) | mesuré : 2 sur l'accueil |
| API (`/api/...`) | `connect-src` | `'self'` | déduit (URL relative) |
| Websocket Socket.IO | `connect-src` | `wss://onzscore.com` et `wss://staging.onzscore.com` (`'self'` suffit pour les navigateurs récents ; explicite pour Safari plus ancien) | déduit |
| Polices | `font-src` | `'self'` | mesuré |
| Logos d'équipes et de ligues (`media*.api-sports.io`) | `img-src` | `'self'` tant que tout passe par `next/image` ; ajouter `https://media.api-sports.io https://media-2.api-sports.io https://media-3.api-sports.io` si un `<img>` brut ou `unoptimized` apparaît | déduit |
| Redirection Stripe Checkout / portail | aucune | une navigation de page n'est pas limitée par `connect-src` ni `frame-src` ; `form-action` ne s'applique que si un `<form>` poste vers Stripe | déduit |
| Lien vers `zahtech.org` | aucune | simple lien | mesuré |

### Si Stripe.js ou Elements est adopté plus tard (non utilisé aujourd'hui)

- `script-src` : `https://js.stripe.com`
- `frame-src` : `https://js.stripe.com https://hooks.stripe.com`
- `connect-src` : `https://api.stripe.com`

### Si ces fonctionnalités arrivent (présentes sur d'autres branches, pas sur `develop`)

- Service worker et installation PWA : `worker-src 'self'`, `manifest-src 'self'`.
- Si les statistiques Cloudflare (Web Analytics) sont activées : `script-src https://static.cloudflareinsights.com`
  et `connect-src https://cloudflareinsights.com`. Elles ne sont pas activées par ce dépôt.

## Le vrai travail : les scripts inline

Next.js émet des `<script>` inline pour amorcer l'hydratation. Une `script-src 'self'` sans exception les bloque et
**casse le site**. Deux options :

1. **Nonce par requête** (recommandé) : un middleware Next génère un nonce, l'ajoute à la CSP de la réponse et à la
   requête pour que Next le mette sur ses scripts. Cela force le rendu dynamique de toutes les pages concernées
   (pas de cache statique) et demande de **retirer l'en-tête CSP de nginx pour cette route** (sinon deux CSP se
   combinent, la plus stricte gagne).
2. `'unsafe-inline'` dans `script-src` : fonctionne sans changement, mais annule l'essentiel de l'intérêt d'une CSP
   contre le XSS. À éviter.

Le nonce se pose donc côté Next (`frontend/src/middleware.ts`) et pas dans nginx.

## Plan de déploiement

1. Mesurer les autres pages (voir ci-dessus) avec un navigateur : console ouverte, politique en `Report-Only`.
2. Servir `Content-Security-Policy-Report-Only` sur **staging** et lire les violations pendant quelques jours
   (ajouter une `report-uri` / `report-to` ou lire la console).
3. Corriger la politique, puis passer en `Content-Security-Policy` sur staging, puis en production.
4. Retirer le `frame-ancestors 'none'` isolé de nginx une fois la politique complète en place (il en fait partie).

## Définition de « terminé »

- Aucune violation dans la console sur les parcours : accueil, inscription, connexion, abonnement (aller-retour Stripe),
  détail d'un match avec données en direct, déconnexion.
- La politique ne contient ni `'unsafe-inline'` dans `script-src` ni `*`.
- La route `/api/*` garde `default-src 'none'`.
