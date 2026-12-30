import os
import re
import uuid
import hashlib
import secrets
from pathlib import Path
from datetime import datetime, timezone

from fastapi import FastAPI, Depends, HTTPException, Request, Response, UploadFile, File
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import (
    create_engine, String, Text, Boolean, DateTime, JSON,
    select, or_
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, Session, sessionmaker
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired

APP_NAME = os.getenv("APP_NAME", "abhxsays")
DATABASE_URL = os.environ["DATABASE_URL"]
if DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+psycopg://", 1)

UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", "/app/uploads"))
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

SECRET = os.environ["SESSION_SECRET"]
ADMIN_USERNAME = os.environ["ADMIN_USERNAME"]
ADMIN_PASSWORD = os.environ["ADMIN_PASSWORD"]
COOKIE_NAME = "abhxsays_session"
COOKIE_SECURE = os.getenv("SITE_URL", "").startswith("https://")
LOGIN_WINDOW_SECONDS = 5 * 60
LOGIN_MAX_FAILURES = 5

INTRO_POST_TITLE = "A Brief Note on Space"
INTRO_POST_SLUG = "a-brief-note-on-space"
INTRO_POST_CONTENT = """Space begins where the familiar ends. Beyond the thin blue edge of our atmosphere, the universe opens into a scale that is difficult to hold in the mind: stars born and fading, galaxies moving through darkness, and worlds carrying stories we have not yet learned to read.

We are made from the same ancient elements forged inside stars. That connection makes looking upward feel less like an escape and more like a return to context. The universe is vast, but it is not separate from us; it is the place from which every question, every dream, and every small act of wonder emerged.

This is a small beginning for a space to write, notice, and keep asking better questions."""
LAB_POST_TITLE = "Distributed Cloud Computing Lab: Mumbai University MCA Practical Topics"
LAB_POST_SLUG = "distributed-cloud-computing-lab-mumbai-university-mca"
LAB_POST_CONTENT = """The Distributed System and Cloud Computing Lab (MCAL34) in the University of Mumbai MCA syllabus brings together practical distributed programming and cloud-service exercises. The official 2021–22 syllabus lists the lab as a 2-hour, 1-credit course with practical and oral evaluation, and recommends a basic understanding of distributed systems and cloud computing.

Core practical topics

1. Remote process communication: build a multi-client chat server using sockets, where multiple clients communicate concurrently through a server.

2. Remote Procedure Call (RPC): implement client-server programs such as a server calculator, date-time server, and remote function calls using datagrams.

3. Java Remote Method Invocation (RMI): create a remote interface, register the service, and invoke server-side methods from a client.

4. Remote object communication: use remote interfaces and object stubs to retrieve data from a server. The suggested exercises include JDBC-backed library and electricity-bill examples.

5. Mutual exclusion: implement distributed mutual exclusion with the token-ring algorithm and understand why controlled access is required in concurrent systems.

6. Cloud computing services: study and demonstrate SaaS, PaaS, IaaS, and Storage as a Service using a small practical example.

7. Identity management: demonstrate authentication and authorization so that only permitted users can access a cloud application or resource.

8. Cloud application development: build and deploy a small application using a cloud platform. The syllabus references Windows Azure/Amazon AWS tooling and Google App Engine.

How to prepare for the practical

For every experiment, keep four things ready: the problem statement, a short architecture diagram, the source code with comments, and a test run showing client/server or cloud output. Be ready to explain process communication, RPC versus RMI, stubs, token passing, service models, identity management, and the difference between local execution and cloud deployment.

The practical list and tools can change with the syllabus version or department setup, so use this as a preparation guide and confirm the current experiment list with your college. The topics summarized here are based on the University of Mumbai MCA 2021–22 syllabus, especially the MCAL34 objectives and suggested practical list."""
UPLOAD_REFERENCE_RE = re.compile(r"/uploads/([A-Za-z0-9._-]+)")

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


class Admin(Base):
    __tablename__ = "admins"
    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(100), unique=True)
    password_hash: Mapped[str] = mapped_column(String(300))


class LoginAttempt(Base):
    __tablename__ = "login_attempts"
    key: Mapped[str] = mapped_column(String(255), primary_key=True)
    failures: Mapped[int] = mapped_column(default=0)
    first_failed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Post(Base):
    __tablename__ = "posts"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200), default="")
    slug: Mapped[str] = mapped_column(String(220), unique=True, nullable=True)
    content: Mapped[str] = mapped_column(Text)
    images: Mapped[list] = mapped_column(JSON, default=list)
    published: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    hashed = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 310000)
    return salt + "$" + hashed.hex()


def slugify(value: str) -> str:
    value = re.sub(r"[^a-z0-9]+", "-", (value or "").lower()).strip("-")
    return value[:220] or "untitled-note"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt, expected = stored.split("$", 1)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 310000).hex()
        return secrets.compare_digest(actual, expected)
    except (ValueError, AttributeError):
        return False


serializer = URLSafeTimedSerializer(SECRET, salt="abhxsays-session")


def current_admin(request: Request, db: Session = Depends(get_db)):
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="Login required")
    try:
        data = serializer.loads(token, max_age=7 * 24 * 60 * 60)
    except (BadSignature, SignatureExpired):
        raise HTTPException(status_code=401, detail="Session expired")
    admin = db.get(Admin, data.get("admin_id"))
    if not admin:
        raise HTTPException(status_code=401, detail="Invalid session")
    return admin


class LoginInput(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=256)


class ChangePasswordInput(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=12, max_length=256)


class PostInput(BaseModel):
    title: str = Field(default="", max_length=200)
    slug: str = Field(default="", max_length=220)
    content: str = Field(min_length=1, max_length=200000)
    images: list[str] = Field(default_factory=list, max_length=50)
    published: bool = True


def post_data(post: Post):
    return {
        "id": post.id,
        "title": post.title,
        "slug": post.slug,
        "content": post.content,
        "images": post.images or [],
        "published": post.published,
        "created_at": post.created_at.isoformat() if post.created_at else None,
        "updated_at": post.updated_at.isoformat() if post.updated_at else None,
    }


def upload_names_from_post(post: Post):
    values = set(post.images or [])
    values.update(UPLOAD_REFERENCE_RE.findall(post.content or ""))
    return {value.rsplit("/", 1)[-1] for value in values if value}


def cleanup_uploads(db: Session, candidates):
    if not candidates:
        return
    referenced = set()
    for images, content in db.execute(select(Post.images, Post.content)).all():
        referenced.update(str(value).rsplit("/", 1)[-1] for value in (images or []) if value)
        referenced.update(UPLOAD_REFERENCE_RE.findall(content or ""))

    upload_root = UPLOAD_DIR.resolve()
    for name in candidates:
        path = (UPLOAD_DIR / name).resolve()
        if name in referenced or path.parent != upload_root or path.suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp", ".gif"}:
            continue
        try:
            path.unlink(missing_ok=True)
        except OSError:
            pass


app = FastAPI(title=APP_NAME)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if request.url.path.startswith("/api/auth/"):
        response.headers["Cache-Control"] = "no-store"
    if COOKIE_SECURE:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


@app.on_event("startup")
def startup():
    with SessionLocal() as db:
        admin = db.scalar(select(Admin).limit(1))
        if not admin:
            db.add(Admin(
                username=ADMIN_USERNAME,
                password_hash=hash_password(ADMIN_PASSWORD)
            ))
            db.commit()
        intro_post = db.scalar(select(Post).where(Post.slug == INTRO_POST_SLUG))
        if not intro_post:
            db.add(Post(
                title=INTRO_POST_TITLE,
                slug=INTRO_POST_SLUG,
                content=INTRO_POST_CONTENT,
                images=[],
                published=True
            ))
            db.commit()
        lab_post = db.scalar(select(Post).where(Post.slug == LAB_POST_SLUG))
        if not lab_post:
            db.add(Post(
                title=LAB_POST_TITLE,
                slug=LAB_POST_SLUG,
                content=LAB_POST_CONTENT,
                images=[],
                published=True
            ))
            db.commit()


app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")


@app.get("/api/health")
def health():
    return {"status": "ok", "app": APP_NAME}


@app.post("/api/auth/login")
def login(data: LoginInput, request: Request, response: Response, db: Session = Depends(get_db)):
    client_key = request.headers.get("x-real-ip") or (request.client.host if request.client else "unknown")
    attempt = db.get(LoginAttempt, client_key)
    first_failed_at = attempt.first_failed_at.replace(tzinfo=timezone.utc) if attempt and attempt.first_failed_at.tzinfo is None else (attempt.first_failed_at if attempt else None)
    attempt_age = (datetime.now(timezone.utc) - first_failed_at).total_seconds() if first_failed_at else 0
    if attempt and attempt_age >= LOGIN_WINDOW_SECONDS:
        db.delete(attempt)
        db.commit()
        attempt = None
    if attempt and attempt.failures >= LOGIN_MAX_FAILURES:
        retry_after = max(1, int(LOGIN_WINDOW_SECONDS - attempt_age))
        raise HTTPException(
            status_code=429,
            detail="Too many login attempts. Try again later.",
            headers={"Retry-After": str(retry_after)}
        )

    admin = db.scalar(select(Admin).where(Admin.username == data.username))
    if not admin or not verify_password(data.password, admin.password_hash):
        if attempt:
            attempt.failures += 1
        else:
            db.add(LoginAttempt(
                key=client_key,
                failures=1,
                first_failed_at=datetime.now(timezone.utc)
            ))
        db.commit()
        raise HTTPException(status_code=401, detail="Invalid username or password")

    if attempt:
        db.delete(attempt)
        db.commit()
    token = serializer.dumps({"admin_id": admin.id})
    response.set_cookie(
        COOKIE_NAME, token,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="lax",
        max_age=7 * 24 * 60 * 60,
        path="/"
    )
    return {"ok": True, "username": admin.username}


@app.post("/api/auth/logout")
def logout(response: Response):
    response.delete_cookie(COOKIE_NAME, path="/")
    return {"ok": True}


@app.get("/api/auth/me")
def me(admin: Admin = Depends(current_admin)):
    return {"authenticated": True, "username": admin.username}


@app.post("/api/auth/password")
def change_password(
    data: ChangePasswordInput,
    admin: Admin = Depends(current_admin),
    db: Session = Depends(get_db)
):
    if not verify_password(data.current_password, admin.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    if data.current_password == data.new_password:
        raise HTTPException(status_code=400, detail="New password must be different")
    admin.password_hash = hash_password(data.new_password)
    db.commit()
    return {"ok": True}


@app.get("/api/posts")
def public_posts(q: str = "", db: Session = Depends(get_db)):
    stmt = select(Post).where(Post.published.is_(True))
    if q.strip():
        term = f"%{q.strip()}%"
        stmt = stmt.where(or_(Post.title.ilike(term), Post.content.ilike(term)))
    stmt = stmt.order_by(Post.created_at.desc())
    return [post_data(p) for p in db.scalars(stmt).all()]


@app.get("/api/posts/{post_id}")
def public_post(post_id: int, db: Session = Depends(get_db)):
    post = db.get(Post, post_id)
    if not post or not post.published:
        raise HTTPException(status_code=404, detail="Post not found")
    return post_data(post)


@app.get("/api/admin/posts")
def admin_posts(
    q: str = "",
    admin: Admin = Depends(current_admin),
    db: Session = Depends(get_db)
):
    stmt = select(Post)
    if q.strip():
        term = f"%{q.strip()}%"
        stmt = stmt.where(or_(Post.title.ilike(term), Post.content.ilike(term)))
    stmt = stmt.order_by(Post.updated_at.desc())
    return [post_data(p) for p in db.scalars(stmt).all()]


@app.post("/api/admin/posts")
def create_post(
    data: PostInput,
    admin: Admin = Depends(current_admin),
    db: Session = Depends(get_db)
):
    payload = data.model_dump()
    payload["slug"] = slugify(payload["slug"] or payload["title"] or payload["content"])
    if db.scalar(select(Post).where(Post.slug == payload["slug"])):
        raise HTTPException(status_code=409, detail="That slug is already in use")
    post = Post(**payload)
    db.add(post)
    db.commit()
    db.refresh(post)
    return post_data(post)


@app.put("/api/admin/posts/{post_id}")
def update_post(
    post_id: int,
    data: PostInput,
    admin: Admin = Depends(current_admin),
    db: Session = Depends(get_db)
):
    post = db.get(Post, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    old_uploads = upload_names_from_post(post)
    payload = data.model_dump()
    payload["slug"] = slugify(payload["slug"] or payload["title"] or payload["content"])
    duplicate = db.scalar(select(Post).where(Post.slug == payload["slug"], Post.id != post_id))
    if duplicate:
        raise HTTPException(status_code=409, detail="That slug is already in use")
    for key, value in payload.items():
        setattr(post, key, value)
    post.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(post)
    cleanup_uploads(db, old_uploads - upload_names_from_post(post))
    return post_data(post)


@app.delete("/api/admin/posts/{post_id}")
def delete_post(
    post_id: int,
    admin: Admin = Depends(current_admin),
    db: Session = Depends(get_db)
):
    post = db.get(Post, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    uploads = upload_names_from_post(post)
    db.delete(post)
    db.commit()
    cleanup_uploads(db, uploads)
    return {"ok": True}


@app.post("/api/admin/uploads")
async def upload_image(
    admin: Admin = Depends(current_admin),
    file: UploadFile = File(...)
):
    allowed = {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "image/gif": ".gif"
    }
    if file.content_type not in allowed:
        raise HTTPException(status_code=400, detail="Only JPG, PNG, WEBP and GIF images are allowed")

    content = await file.read(10 * 1024 * 1024 + 1)
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Image exceeds 10 MB limit")
    signatures = {
        "image/jpeg": content.startswith(b"\xff\xd8\xff"),
        "image/png": content.startswith(b"\x89PNG\r\n\x1a\n"),
        "image/gif": content.startswith((b"GIF87a", b"GIF89a")),
        "image/webp": content.startswith(b"RIFF") and content[8:12] == b"WEBP"
    }
    if not signatures[file.content_type]:
        raise HTTPException(status_code=400, detail="The uploaded file is not a valid image")

    name = uuid.uuid4().hex + allowed[file.content_type]
    (UPLOAD_DIR / name).write_bytes(content)
    return {"url": "/uploads/" + name}
