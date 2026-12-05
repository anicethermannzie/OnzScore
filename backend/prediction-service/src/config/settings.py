from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # ── Service ──────────────────────────────────────────────────────────────
    port: int = 8000
    debug: bool = False
    environment: str = "development"

    # ── Match service ────────────────────────────────────────────────────────
    match_service_url: str = "http://localhost:3002"
    match_service_timeout: float = 10.0

    # Upper bound on fixtures predicted concurrently. Each fixture costs five
    # upstream calls (fixture + 2 team stats + h2h + odds), so an unbounded
    # gather over a full matchday fired ~600 simultaneous requests at
    # match-service and burned the API-Football quota in a single page load.
    max_concurrent_predictions: int = 8
    # Explicit opt-in: scheduled publication consumes the shared provider budget.
    enable_coupon_publication: bool = False

    # ── Auth ─────────────────────────────────────────────────────────────────
    # Verify access tokens locally before checking authoritative session state.
    jwt_access_secret: str = ""
    auth_service_url: str = "http://localhost:3001"
    internal_api_key: str = ""
    session_validation_timeout: float = 2.0

    # ── Redis ────────────────────────────────────────────────────────────────
    redis_host: str = "localhost"
    redis_port: int = 6379
    redis_password: str = ""
    # Path of a secret file holding the password (preferred; wins over redis_password).
    redis_password_file: str = ""

    # ── Cache ────────────────────────────────────────────────────────────────
    prediction_cache_ttl: int = 1800  # 30 minutes
    pre_match_prediction_cache_ttl: int = 21600  # six hours, bounded by kick-off

    # Pre-computes every fixture's prediction once at midnight UTC regardless of
    # whether anyone requests it that day — each fixture costs match-service
    # calls that can themselves miss cache and hit API-Football. Off by default
    # so an idle deployment spends zero quota; a production deployment with a
    # predictable daily user base can opt in.
    enable_prediction_warmup: bool = False

    # ── Track record (PostgreSQL) ────────────────────────────────────────────
    # Every 1X2 prediction served before kick-off is written to a ledger and
    # graded against the final score, so the accuracy shown to users is
    # measured, not claimed. Leaving DB_HOST empty disables the ledger: the
    # service still predicts, and /predictions/track-record answers 503.
    db_host: str = ""
    db_port: int = 5432
    db_name: str = "betaction"
    db_user: str = "postgres"
    db_password: str = ""
    db_connect_timeout: float = 5.0

    # Grading costs one match-service fixture lookup per finished prediction,
    # so the batch is bounded to keep API-Football quota predictable.
    track_record_grading_interval_minutes: int = 30
    track_record_grading_batch: int = 25
    # Bump when the algorithm changes so results stay attributable to a model.
    model_version: str = "v1"

    # ── AI match chat (OpenAI-compatible chat completions) ───────────────────
    # Default provider: Z.ai (GLM). Any OpenAI-compatible endpoint works by
    # changing the three values. Empty LLM_API_KEY disables the chat (503).
    llm_base_url: str = "https://api.z.ai/api/paas/v4"
    llm_api_key: str = ""
    llm_model: str = "glm-5.3-flash"
    llm_timeout: float = 30.0
    llm_max_tokens: int = 500
    # Messages per user per UTC day: the cost cap.
    chat_daily_limit_free: int = 5
    chat_daily_limit_vip: int = 50
    chat_global_daily_limit: int = 300
    compute_daily_limit_free: int = 150
    compute_daily_limit_vip: int = 600
    compute_daily_limit_anonymous: int = 100

    # ── Algorithm defaults ───────────────────────────────────────────────────
    league_avg_goals: float = 1.5  # average goals per team per match

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", protected_namespaces=()
    )

    @property
    def track_record_enabled(self) -> bool:
        return bool(self.db_host)

    @property
    def is_production(self) -> bool:
        return self.environment.lower() in {"production", "prod"}


settings = Settings()
