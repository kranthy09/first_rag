from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Database
    DATABASE_URL: str

    # Celery
    CELERY_BROKER_URL: str
    CELERY_RESULT_BACKEND: str

    # Redis
    REDIS_URL: str

    # Agentset
    AGENTSET_API_KEY: str

    # LLM
    OPENAI_API_KEY: str = ""

    # App
    CORS_ORIGINS: list[str] = ["http://localhost:3000"]


def get_settings() -> Settings:
    return Settings()


settings = get_settings()
