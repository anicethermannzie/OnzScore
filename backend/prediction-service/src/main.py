import logging
import sys
from contextlib import asynccontextmanager
from datetime import datetime

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI

from src.config.database import close_database, init_database
from src.config.redis_client import init_redis, close_redis, get_redis
from src.config.settings import settings
from src.health import build_health_router
from src.routers.prediction_router import router as prediction_router
from src.services.match_data_service import match_data_service
from src.services.session_validation import close_client as close_session_client
from src.services.track_record import run_grading_job
from src.services.ticket_record import run_ticket_grading_job
from src.services.week_ticket import run_publish_job
from src.services.user_coupons import run_user_coupon_grading_job

# ── Logging ──────────────────────────────────────────────────────────────────
# Replaces bare print() calls: levels, timestamps and module names, on stdout
# where the container runtime collects them.
logging.basicConfig(
    level=logging.DEBUG if settings.debug else logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
    stream=sys.stdout,
)
logger = logging.getLogger("prediction-service")


# ── Scheduler ────────────────────────────────────────────────────────────────

scheduler = AsyncIOScheduler(timezone="UTC")


async def warm_today_predictions_cache() -> None:
    """
    Scheduled job: pre-compute predictions for all of today's matches.
    Runs once at midnight UTC so the first requests of the day are instant.
    """
    from src.services.prediction_service import predict_fixtures_by_date

    today = datetime.utcnow().strftime("%Y-%m-%d")
    logger.info("Warming prediction cache for %s", today)
    try:
        predictions = await predict_fixtures_by_date(today)
        logger.info("Cache warm complete for %s (%d fixtures)", today, len(predictions))
    except Exception:
        logger.exception("Cache warm failed for %s", today)


# ── Lifespan ─────────────────────────────────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    await init_redis()
    ledger = await init_database()

    if not settings.jwt_access_secret:
        # Supplied credentials fail closed with 503 without the shared secret.
        # Requests without authentication retain public/free access.
        logger.error(
            "JWT_ACCESS_SECRET is not set — authenticated requests will be rejected "
            "with 503; anonymous public/free access remains available"
        )

    # Rebuild the job list on every startup so a job from a previous lifespan
    # (tests restart the app in-process) never starts the scheduler on its own.
    scheduler.remove_all_jobs()

    if settings.enable_prediction_warmup:
        scheduler.add_job(
            warm_today_predictions_cache,
            trigger="cron",
            hour=0,
            minute=1,
            id="warm_today_cache",
            replace_existing=True,
        )
    else:
        logger.info("Prediction cache warm-up disabled (ENABLE_PREDICTION_WARMUP=false)")

    if ledger is not None:
        if settings.enable_coupon_publication:
            scheduler.add_job(run_publish_job, trigger="cron", hour="0,6", minute=5,
                              id="publish_coupons", replace_existing=True, max_instances=1)
        # Grades only predictions someone was actually shown, so it spends
        # quota in proportion to real usage — unlike the warm-up job.
        scheduler.add_job(
            run_grading_job,
            trigger="interval",
            minutes=settings.track_record_grading_interval_minutes,
            id="grade_track_record",
            replace_existing=True,
        )
        # Coupons are graded from the scores the job above stores: no extra
        # upstream calls.
        scheduler.add_job(
            run_ticket_grading_job,
            trigger="interval",
            minutes=settings.track_record_grading_interval_minutes,
            id="grade_coupons",
            replace_existing=True,
        )
        # "Mes coupons": users' own coupons, graded the same way.
        scheduler.add_job(
            run_user_coupon_grading_job,
            trigger="interval",
            minutes=settings.track_record_grading_interval_minutes,
            id="grade_user_coupons",
            replace_existing=True,
        )

    if scheduler.get_jobs():
        scheduler.start()
        logger.info("Scheduler started (%s)", ", ".join(j.id for j in scheduler.get_jobs()))

    yield

    # Shutdown
    if scheduler.running:
        scheduler.shutdown(wait=False)
    await match_data_service.aclose()
    await close_session_client()
    await close_database()
    await close_redis()
    logger.info("Shutdown complete")


# ── App ───────────────────────────────────────────────────────────────────────

# The interactive docs describe the paid algorithm's full surface, so they are
# served outside production only.
_docs_enabled = not settings.is_production

app = FastAPI(
    title="OnzScore Prediction Service",
    description="AI-powered football match predictions using weighted multi-factor analysis",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs" if _docs_enabled else None,
    redoc_url="/redoc" if _docs_enabled else None,
    openapi_url="/openapi.json" if _docs_enabled else None,
)

# ── Routes ────────────────────────────────────────────────────────────────────

class _LazyRedis:
    """The Redis client is created in the lifespan, after this module is imported."""

    async def ping(self):
        return await get_redis().ping()


# /health and /ready (deliberately no match_service_url or other internal detail:
# they are reachable through the gateway).
app.include_router(build_health_router(service="prediction-service", redis_client=_LazyRedis()))
app.include_router(prediction_router)
