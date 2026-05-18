from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer
from pydantic import BaseModel
from sqlalchemy.orm import Session
from passlib.context import CryptContext
import re
# use pbkdf2_sha256 instead of bcrypt to avoid byte-limit and bcrypt weirdness
from jose import JWTError, jwt
from datetime import datetime, timedelta
from app.core.config import settings
from app.db import get_db
from app.db_models import User

router = APIRouter()
pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")
EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PASSWORD_MIN_LEN = 8
PASSWORD_MAX_LEN = 128

class RegisterIn(BaseModel):
    email: str
    password: str

class Token(BaseModel):
    access_token: str
    token_type: str


class MeOut(BaseModel):
    id: int
    email: str
    is_active: bool


def verify_password(plain, hashed):
    # bcrypt only processes up to 72 bytes; mimic truncation to avoid errors
    return pwd_context.verify(plain[:72], hashed)


def get_password_hash(password):
    # truncate input to 72 bytes per bcrypt limitation
    pwd = password[:72]
    return pwd_context.hash(pwd)


DUMMY_HASH = get_password_hash("DummyPassword123!")


def normalize_email(email: str) -> str:
    return (email or "").strip().lower()


def validate_email_or_raise(email: str):
    if not email:
        raise HTTPException(status_code=422, detail="Email is required")
    if len(email) > 254:
        raise HTTPException(status_code=422, detail="Email is too long")
    if not EMAIL_REGEX.match(email):
        raise HTTPException(status_code=422, detail="Invalid email format")


def validate_password_or_raise(password: str):
    if password is None:
        raise HTTPException(status_code=422, detail="Password is required")
    if len(password) < PASSWORD_MIN_LEN:
        raise HTTPException(status_code=422, detail="Password must be at least 8 characters")
    if len(password) > PASSWORD_MAX_LEN:
        raise HTTPException(status_code=422, detail="Password is too long")
    if not re.search(r"[A-Z]", password):
        raise HTTPException(status_code=422, detail="Password must include at least one uppercase letter")
    if not re.search(r"[a-z]", password):
        raise HTTPException(status_code=422, detail="Password must include at least one lowercase letter")
    if not re.search(r"\d", password):
        raise HTTPException(status_code=422, detail="Password must include at least one number")
    if not re.search(r"[^\w\s]", password):
        raise HTTPException(status_code=422, detail="Password must include at least one special character")


def create_access_token(data: dict, expires_delta: timedelta | None = None):
    to_encode = data.copy()
    expire = datetime.utcnow() + (expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    return encoded_jwt

# OAuth2 scheme for token extraction
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")

async def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)):
    credentials_exception = HTTPException(
        status_code=401,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        email: str | None = payload.get("sub")
        if email is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception
    user = db.query(User).filter(User.email == email).first()
    if user is None:
        raise credentials_exception
    if not user.is_active:
        raise HTTPException(status_code=403, detail="User account is inactive")
    return user


@router.post("/register", response_model=Token)
def register(payload: RegisterIn, db: Session = Depends(get_db)):
    email = normalize_email(payload.email)
    validate_email_or_raise(email)
    validate_password_or_raise(payload.password)

    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    user = User(email=email, hashed_password=get_password_hash(payload.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token({"sub": user.email})
    return {"access_token": token, "token_type": "bearer"}


class LoginIn(BaseModel):
    email: str
    password: str


@router.post("/login", response_model=Token)
def login(payload: LoginIn, db: Session = Depends(get_db)):
    email = normalize_email(payload.email)
    validate_email_or_raise(email)
    if payload.password is None or payload.password == "":
        raise HTTPException(status_code=422, detail="Password is required")

    user = db.query(User).filter(User.email == email).first()
    if not user:
        verify_password(payload.password, DUMMY_HASH)
        raise HTTPException(status_code=401, detail="Invalid credentials")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="User account is inactive")
    if not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    token = create_access_token({"sub": user.email})
    return {"access_token": token, "token_type": "bearer"}


@router.get("/me", response_model=MeOut)
def me(current_user: User = Depends(get_current_user)):
    return {"id": current_user.id, "email": current_user.email, "is_active": current_user.is_active}
