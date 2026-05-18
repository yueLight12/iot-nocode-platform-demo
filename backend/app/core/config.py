import os
import secrets
import pydantic

if getattr(pydantic, '__version__', '').startswith('1.'):
    from pydantic import BaseSettings
else:
    try:
        from pydantic_settings import BaseSettings
    except Exception as e:
        raise RuntimeError("pydantic v2 detected but 'pydantic-settings' is not installed. Please run: pip install pydantic-settings") from e


class Settings(BaseSettings):
    DATABASE_URL: str = 'sqlite:///./data.db'
    SECRET_KEY: str = os.getenv('SECRET_KEY') or secrets.token_urlsafe(32)
    ALGORITHM: str = 'HS256'
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    ORION_URL: str = 'http://localhost:1026/v2/entities'
    QUANTUMLEAP_NOTIFY_URL: str = 'http://quantumleap:8668/v2/notify'
    MAX_UPLOAD_MB: int = 50


settings = Settings()
