<div align="center">

# ⚽ Matchwise

### AI-powered football predictions

[![Build Status](https://img.shields.io/github/actions/workflow/status/anicethermannzie/matchwise/ci.yml?branch=main&style=flat-square&logo=github)](https://github.com/anicethermannzie/matchwise/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](https://opensource.org/licenses/MIT)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=flat-square)](http://makeapullrequest.com)
[![Made with Next.js](https://img.shields.io/badge/Made%20with-Next.js-000000?style=flat-square&logo=nextdotjs)](https://nextjs.org/)
[![Node.js](https://img.shields.io/badge/Node.js-20+-339933?style=flat-square&logo=nodedotjs)](https://nodejs.org/)
[![Python](https://img.shields.io/badge/Python-3.11+-3776AB?style=flat-square&logo=python)](https://python.org/)

<br />

<!-- screenshot -->

<br />

*AI-powered football predictions — statistical match analysis, built for the modern web.*

[Live Demo](#) · [Report Bug](https://github.com/anicethermannzie/matchwise/issues) · [Request Feature](https://github.com/anicethermannzie/matchwise/issues)

</div>

---

## 📋 Table of Contents

- [About](#-about)
- [Naming](#-naming)
- [Tech Stack](#-tech-stack)
- [Architecture](#-architecture)
- [Getting Started](#-getting-started)
- [Project Structure](#-project-structure)
- [API Endpoints](#-api-endpoints)
- [Roadmap](#-roadmap)
- [Contributing](#-contributing)
- [License](#-license)

---

## 🎯 About

**Matchwise** is a full-stack football/soccer match prediction web application inspired by ESPN. It leverages **AI-powered algorithms** to generate accurate match predictions by analyzing:

- 📊 **Team Form** — Recent performance across all competitions
- 🤝 **Head-to-Head Stats** — Historical matchup records between teams
- 📈 **Historical Data** — Long-term trends, home/away performance, goal averages
- 🧠 **ML Predictions** — FastAPI-powered machine learning service for outcome probabilities

Built as a **production-grade monorepo** with microservices architecture, containerized with Docker, deployed on AWS, and monitored with Prometheus & Grafana — designed to showcase modern full-stack and DevOps engineering.

> **Disclaimer:** Matchwise is a statistical analysis tool built by ZahTech LLC. It does not accept bets or process wagers. No prediction is guaranteed.

---

## 🏷️ Naming

**Matchwise** is the product brand — everything a user, reviewer or recruiter sees.

**`betaction`** is retained as the internal technical identifier for everything that would break if it changed without a coordinated migration: Docker container/service/network/volume names, the database name, Terraform resources and state (S3 bucket, DynamoDB lock table, ECR repositories, RDS, IAM), CI image tags, cookie / storage keys and the `X-Requested-With` header value, and internal variable, enum and API-route names (for example `/predictions/tickets/*`, `ultra_safe`). Renaming any of these would break running infrastructure or stored sessions without changing anything a user sees.

The GitHub repository itself is named `matchwise` (renamed from `betaction`) — unlike the identifiers above, a repo rename has no running state to break; GitHub redirects the old URL automatically.

Display-only vocabulary differs from the internal names on purpose: a "ticket" in code is a **combo** in the UI, the `ultra_safe / safe / moderate / risky` tiers are shown as **Steady / Balanced / Bold / Long Shot**, and the frontend route `/tickets` is now `/picks` (the old URL redirects).

---

## 🛠️ Tech Stack

| Layer          | Technologies                                                                 |
|----------------|------------------------------------------------------------------------------|
| **Frontend**   | Next.js 14, React 18, Tailwind CSS, shadcn/ui                               |
| **Backend**    | Node.js, Express, Python, FastAPI                                            |
| **Database**   | PostgreSQL 16, Redis 7                                                       |
| **DevOps**     | Docker, GitHub Actions, Terraform                                            |
| **Cloud**      | AWS ECS Fargate, RDS, ElastiCache, S3, CloudFront                           |
| **Monitoring** | Prometheus, Grafana, AlertManager                                            |
| **API Gateway**| Nginx                                                                        |

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                          Client Browser                              │
│                     Next.js 14 Frontend (React 18)                  │
└───────────────────────────────┬─────────────────────────────────────┘
                                │ HTTPS
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│                        API Gateway (Nginx)                           │
│                    Rate Limiting · SSL Termination                   │
└──────┬─────────────┬──────────────┬──────────────┬──────────────────┘
       │             │              │              │
       ▼             ▼              ▼              ▼
┌──────────┐  ┌──────────┐  ┌──────────────┐  ┌──────────────────┐
│   Auth   │  │  Match   │  │  Prediction  │  │  Notification    │
│ Service  │  │ Service  │  │   Service    │  │    Service       │
│  (Node)  │  │  (Node)  │  │  (FastAPI)   │  │    (Node)        │
└────┬─────┘  └────┬─────┘  └──────┬───────┘  └────────┬─────────┘
     │              │               │                    │
     └──────────────┴───────────────┴────────────────────┘
                                │
               ┌────────────────┴────────────────┐
               │                                 │
               ▼                                 ▼
     ┌──────────────────┐              ┌──────────────────┐
     │   PostgreSQL 16  │              │     Redis 7       │
     │  (Primary Data)  │              │  (Cache · Queue)  │
     └──────────────────┘              └──────────────────┘
```

---

## 🚀 Getting Started

### Prerequisites

Make sure you have the following installed:

- **Node.js** v20+
- **Python** 3.11+
- **Docker** & Docker Compose
- **Git**

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/anicethermannzie/matchwise.git
   cd matchwise
   ```

2. **Set up environment variables**
   ```bash
   cp .env.example .env
   # Edit .env with your configuration. REDIS_PASSWORD is required (see "Redis authentication").
   ```

3. **Start all services with Docker Compose**
   ```bash
   docker-compose up --build
   ```

4. **Access the application**
   ```
   Frontend:        http://localhost:3000
   API Gateway:     http://localhost          (/api/auth, /api/matches, /api/predictions, /api/notifications, /socket.io)
   Auth Service:    http://localhost:3001     (loopback only — for a Next.js dev server run on the host)
   Notifications:   http://localhost:3003     (loopback only — the browser's Socket.IO endpoint)
   ```

   PostgreSQL, Redis, the match service and the prediction service are **not**
   published to the host; they are reachable only from other containers (and
   through the gateway for the two services). To reach them from your machine
   (`psql`, `redis-cli`, FastAPI `/docs`), opt in to loopback-only mappings:

   ```bash
   docker compose -f docker-compose.yml -f docker-compose.dev-ports.yml up -d
   ```

### Redis authentication

Redis requires a password; nothing starts unauthenticated.

- **Compose versions:** verified with Docker Compose **v2.27.0** (the version the EC2
  provisioning script installs) and **v5.0.2**. Other versions are untested; no minimum
  version has been established.
- **Configure:** set `REDIS_PASSWORD` in the root `.env`, then start as usual with
  `docker compose up --build`. The simplest safe value is `openssl rand -hex 32`.
- **The password rule** (identical in the Redis startup script and in all three
  services): exactly one trailing line feed is removed; the result must not be empty and
  must not end with a line break. An empty, newline-only, multi-newline or
  CRLF-terminated value (for example `REDIS_PASSWORD="\n"`) is refused everywhere
  instead of being reinterpreted.
- **Writing the value in `.env`** (checked on both Compose versions above):
  - Safe as written: hex; spaces inside; `#` that is not preceded by a space; `$$` (a
    literal `$`); backslashes; a `"` or `'` inside an unquoted value; Unicode.
  - Wrap the value in **single quotes** to keep `$`, `#`, spaces (including leading and
    trailing ones) and backslashes literal. A single-quoted value cannot contain a `'`
    (Compose refuses to parse it).
  - Unquoted, these are changed: leading/trailing spaces are trimmed, a space followed
    by `#` starts a comment, and `$name` is interpolated (use `$$` or single quotes).
  - In **double quotes**, `$` is interpolated and `\n`, `\\` and similar are processed;
    avoid both. `#`, spaces and an apostrophe are fine.
  - If the stored value differs from what you meant, services still work (they read the
    same value); only a manually typed `redis-cli` password would not match.
- **How it is delivered:** Compose **copies** the value into each of the `redis`,
  `match-service`, `prediction-service` and `notification-service` containers as the file
  `/run/secrets/redis_password`. It is *not* a tmpfs or a read-only mount: it is a
  root-owned, mode `0444` file in the container's writable layer on the host disk, kept
  until the container is removed. The services read it through `REDIS_PASSWORD_FILE`;
  Redis derives its own config from it in memory (tmpfs, mode `0600`). The value is
  therefore not in the Redis process arguments, `docker inspect`, container
  environments, logs, or `docker compose config` output.
- **What this does not protect against:** any process inside those four containers (the
  file is world-readable there); anyone with Docker access on your machine
  (`docker exec … cat /run/secrets/redis_password`, `docker cp`, and `docker commit` or
  `docker export`, which would capture the file); anyone who can read your disk or the
  plaintext `.env` file (git-ignored, but not encrypted — keep it out of backups,
  screenshots and chat); and the environment of the shell that runs `docker compose`.
  It guards against the network and other containers, not against a local administrator.
- **Use `redis-cli` safely** (no password typed, in shell history, or in a command line):

  ```bash
  docker compose exec redis sh -c 'REDISCLI_AUTH="$(cat /run/secrets/redis_password)" redis-cli'
  ```

  From the host (with the opt-in file above) put the value in `REDISCLI_AUTH`, never in `-a`.
- **Rotate:** change `REDIS_PASSWORD` in `.env`, then
  `docker compose up -d --force-recreate redis match-service prediction-service notification-service`.
  The data volume is kept. A service still holding the old value logs
  `Redis authentication failed`.
- **If it is missing or unusable:** unset, `docker compose up` stops with *environment
  variable REDIS_PASSWORD required by secret … is not set*. Empty, newline-only,
  multi-newline or CRLF-terminated, Redis exits with a `FATAL: …` message and never
  starts; the same rule makes a service refuse such a value. If a service is given a wrong
  password, prediction-service and match-service stop at startup and notification-service
  exits — none silently falls back to an in-memory cache.
- **Production:** never reuse a development value. Generate a unique secret per
  environment and deliver it from a secrets manager, not from a file on disk. This setup is
  a single shared password: per-service ACL users and TLS are still to come.

> **Note:** For local development without Docker, see the [Development Guide](./docs/development.md).

---

## 📁 Project Structure

```
matchwise/
├── 📦 frontend/                  # Next.js 14 application
│   ├── app/                      # App Router pages & layouts
│   ├── components/               # Reusable UI components (shadcn/ui)
│   ├── lib/                      # Utilities, hooks, API clients
│   └── public/                   # Static assets
│
├── 🔧 services/
│   ├── auth-service/             # JWT authentication (Node.js/Express)
│   ├── match-service/            # Match data & stats (Node.js/Express)
│   ├── prediction-service/       # ML predictions (Python/FastAPI)
│   └── notification-service/     # Alerts & emails (Node.js/Express)
│
├── 🗄️ database/
│   ├── migrations/               # PostgreSQL migrations
│   └── seeds/                    # Sample data
│
├── 🌐 gateway/
│   └── nginx/                    # Nginx config & rate limiting
│
├── 📊 monitoring/
│   ├── prometheus/               # Metrics collection config
│   ├── grafana/                  # Dashboards & datasources
│   └── alertmanager/             # Alert routing rules
│
├── ☁️ infra/
│   └── terraform/                # AWS infrastructure as code
│       ├── modules/              # Reusable Terraform modules
│       └── environments/         # dev / staging / prod configs
│
├── 🔄 .github/
│   └── workflows/                # GitHub Actions CI/CD pipelines
│
├── docker-compose.yml            # Local development stack
├── docker-compose.prod.yml       # Production stack
└── README.md
```

---

## 🔌 API Endpoints

| Service             | Base Path             | Description                              |
|---------------------|-----------------------|------------------------------------------|
| **Authentication**  | `/api/auth`           | Register, login, refresh tokens, logout  |
| **Matches**         | `/api/matches`        | Fixtures, results, team stats, standings |
| **Predictions**     | `/api/predictions`    | AI match predictions, probabilities      |
| **Notifications**   | `/api/notifications`  | User alerts, email subscriptions         |

<details>
<summary><strong>View detailed endpoint examples</strong></summary>

```http
POST   /api/auth/register          # Create new account
POST   /api/auth/login             # Authenticate & receive JWT
POST   /api/auth/refresh           # Refresh access token

GET    /api/matches                # List upcoming matches
GET    /api/matches/:id            # Match details & stats
GET    /api/matches/:id/h2h        # Head-to-head history

GET    /api/predictions/:matchId   # AI prediction for a match
POST   /api/predictions/batch      # Bulk predictions

GET    /api/notifications          # User notifications
POST   /api/notifications/subscribe # Subscribe to match alerts
```

</details>

---

## 🗺️ Roadmap

- [x] **Phase 1** — Project Setup & Monorepo Structure
- [ ] **Phase 2** — Backend Microservices (Auth, Match, Prediction, Notification)
- [ ] **Phase 3** — Frontend UI (Next.js 14, shadcn/ui, ESPN-inspired design)
- [ ] **Phase 4** — Docker Containerization & Docker Compose
- [ ] **Phase 5** — CI/CD Pipelines (GitHub Actions — test, build, push to ECR)
- [ ] **Phase 6** — Infrastructure as Code (Terraform — VPC, ECS, RDS, ElastiCache)
- [ ] **Phase 7** — AWS Deployment (ECS Fargate, CloudFront, S3, Route 53)
- [ ] **Phase 8** — Monitoring & Observability (Prometheus, Grafana, AlertManager)
- [ ] **Phase 9** — Production Hardening (rate limiting, WAF, audit logging, scaling)

---

## 🤝 Contributing

Contributions are what make the open-source community such an amazing place to learn, inspire, and create. Any contributions you make are **greatly appreciated**.

1. Fork the repository
2. Create your feature branch: `git checkout -b feature/amazing-feature`
3. Commit your changes: `git commit -m 'feat: add amazing feature'`
4. Push to the branch: `git push origin feature/amazing-feature`
5. Open a Pull Request

Please read [CONTRIBUTING.md](./CONTRIBUTING.md) for details on our code of conduct and development process.

---

## 📄 License

Distributed under the **MIT License**. See [`LICENSE`](./LICENSE) for more information.

---

<div align="center">

Built with ❤️ by [Your Name](https://github.com/yourusername)

⭐ **Star this repo if you find it useful!** ⭐

</div>
