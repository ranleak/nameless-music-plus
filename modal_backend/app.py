"""Nameless Music+ production backend.

Deploy with: modal deploy modal_backend/app.py
All persistent audio, derived playback copies, credentials, and library state live
on Modal. ffmpeg performs every conversion; no browser codec support is assumed.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import shutil
import sqlite3
import subprocess
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Generator

import modal
from fastapi import Body, Depends, FastAPI, File, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse

app = modal.App("nameless-music-plus")
volume = modal.Volume.from_name("nameless-music-volume", create_if_missing=True)
secret = modal.Secret.from_name("nameless-music-secrets")
image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg")
    .pip_install("fastapi[standard]>=0.115", "modal>=1.0", "python-multipart>=0.0.9")
)

DATA = Path("/data")
DB_PATH = DATA / "nameless.db"
AUDIO_DIR = DATA / "audio"
CACHE_DIR = DATA / "playback-cache"
INCOMING_DIR = DATA / "incoming"
DB_LOCK = threading.Lock()
SESSION_DAYS = 30
LOSSLESS_CODECS = {
    "alac", "flac", "wavpack", "ape", "tta", "truehd", "mlp", "wmalossless",
    "dsd_lsbf", "dsd_msbf", "dsd_lsbf_planar", "dsd_msbf_planar", "dst",
    "pcm_s8", "pcm_u8", "pcm_s16be", "pcm_s16le", "pcm_u16be", "pcm_u16le",
    "pcm_s24be", "pcm_s24le", "pcm_u24be", "pcm_u24le", "pcm_s32be", "pcm_s32le",
    "pcm_u32be", "pcm_u32le", "pcm_s64be", "pcm_s64le", "pcm_f16le",
    "pcm_f32be", "pcm_f32le", "pcm_f64be", "pcm_f64le", "pcm_alaw", "pcm_mulaw",
}
log = logging.getLogger("nameless-music")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def iso(value: datetime | None = None) -> str:
    return (value or utcnow()).isoformat()


def verbose(extra: bool = False) -> bool:
    return extra or os.environ.get("NAMELESS_VERBOSE", "").lower() in {"1", "true", "yes"}


def ensure_directories() -> None:
    for directory in (DATA, AUDIO_DIR, CACHE_DIR, INCOMING_DIR):
        directory.mkdir(parents=True, exist_ok=True)


class ClosingConnection(sqlite3.Connection):
    """Commit/rollback like sqlite's context manager, then actually close the handle."""

    def __exit__(self, exception_type: Any, exception: Any, traceback: Any) -> bool:
        try:
            if exception_type is None:
                self.commit()
            else:
                self.rollback()
        finally:
            self.close()
        return False


def connect() -> sqlite3.Connection:
    ensure_directories()
    connection = sqlite3.connect(DB_PATH, timeout=30, factory=ClosingConnection)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA journal_mode=WAL")
    connection.execute("PRAGMA foreign_keys=ON")
    connection.execute("PRAGMA busy_timeout=30000")
    return connection


def commit_volume() -> None:
    volume.commit()


def reload_volume() -> None:
    try:
        volume.reload()
    except Exception as error:  # A live reader can briefly prevent a reload.
        if verbose():
            log.info("Volume reload deferred: %s", error)


def init_db() -> None:
    ensure_directories()
    with DB_LOCK, connect() as db:
        db.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'guest',
                active INTEGER NOT NULL DEFAULT 1, expires_at TEXT,
                last_login_at TEXT, created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at TEXT NOT NULL, created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS tracks (
                id TEXT PRIMARY KEY, title TEXT NOT NULL, artist TEXT NOT NULL,
                album TEXT NOT NULL, genre TEXT NOT NULL, year INTEGER,
                duration REAL NOT NULL DEFAULT 0, codec TEXT NOT NULL,
                container TEXT NOT NULL, bitrate INTEGER NOT NULL DEFAULT 0,
                sample_rate INTEGER NOT NULL DEFAULT 0, bit_depth INTEGER,
                channels INTEGER NOT NULL DEFAULT 2, file_size INTEGER NOT NULL DEFAULT 0,
                storage_key TEXT, artwork TEXT, accent TEXT NOT NULL,
                lossless INTEGER NOT NULL DEFAULT 0, source TEXT NOT NULL DEFAULT 'modal',
                play_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS favorites (
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
                created_at TEXT NOT NULL, PRIMARY KEY(user_id, track_id)
            );
            CREATE TABLE IF NOT EXISTS plays (
                id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
                seconds INTEGER NOT NULL DEFAULT 0, played_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS preferences (
                user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                payload TEXT NOT NULL DEFAULT '{}', updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                track_id TEXT NOT NULL, filename TEXT NOT NULL, status TEXT NOT NULL,
                error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS plays_user_time ON plays(user_id, played_at DESC);
            CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
            """
        )
        username = os.environ.get("NAMELESS_ADMIN_USERNAME", "admin").strip().lower()
        password = os.environ.get("NAMELESS_ADMIN_PASSWORD")
        if not password:
            raise RuntimeError("NAMELESS_ADMIN_PASSWORD must be set in the nameless-music-secrets Modal Secret")
        if not db.execute("SELECT 1 FROM users WHERE role='admin'").fetchone():
            db.execute(
                "INSERT INTO users VALUES (?,?,?,?,?,?,?,?)",
                (str(uuid.uuid4()), username, hash_password(password), "admin", 1, None, None, iso()),
            )
    commit_volume()


def hash_password(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=16384, r=8, p=1, dklen=64)
    return f"{salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt_hex, expected = stored.split("$", 1)
        actual = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt_hex), n=16384, r=8, p=1, dklen=64)
        return hmac.compare_digest(actual.hex(), expected)
    except (ValueError, TypeError):
        return False


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def public_user(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"], "username": row["username"], "role": row["role"],
        "active": bool(row["active"]), "expiresAt": row["expires_at"],
        "lastLoginAt": row["last_login_at"], "createdAt": row["created_at"],
    }


def public_track(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"], "title": row["title"], "artist": row["artist"],
        "album": row["album"], "genre": row["genre"], "year": row["year"],
        "duration": row["duration"], "codec": row["codec"].upper(),
        "container": row["container"].upper(), "bitrate": row["bitrate"],
        "sampleRate": row["sample_rate"], "bitDepth": row["bit_depth"],
        "channels": row["channels"], "fileSize": row["file_size"],
        "artwork": row["artwork"], "accent": row["accent"],
        "lossless": bool(row["lossless"]), "source": row["source"],
        "playCount": row["play_count"], "createdAt": row["created_at"],
    }


def current_user(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Authentication required")
    digest = token_hash(authorization.split(" ", 1)[1].strip())
    reload_volume()
    with connect() as db:
        row = db.execute(
            """SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id
               WHERE s.token_hash=? AND s.expires_at>?""",
            (digest, iso()),
        ).fetchone()
    if not row or not row["active"] or (row["expires_at"] and row["expires_at"] <= iso()):
        raise HTTPException(401, "Session expired or revoked")
    return public_user(row)


def admin_user(user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    if user["role"] != "admin":
        raise HTTPException(403, "Administrator access required")
    return user


def run_ffmpeg(arguments: list[str]) -> None:
    command = ["ffmpeg", "-hide_banner", "-nostdin", "-y", *arguments]
    if verbose():
        log.info("Running %s", " ".join(command))
    result = subprocess.run(command, capture_output=True, text=True, timeout=3600)
    if result.returncode:
        raise RuntimeError(result.stderr[-5000:] or "ffmpeg conversion failed")


@app.function(image=image, volumes={"/data": volume}, secrets=[secret], timeout=600)
def probe_media(source_path: str) -> dict[str, Any]:
    """Dedicated ffprobe subfunction: returns stream and tag metadata."""
    reload_volume()
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", source_path],
        capture_output=True, text=True, timeout=120,
    )
    if result.returncode:
        raise RuntimeError(result.stderr[-3000:] or "Could not inspect audio")
    data = json.loads(result.stdout)
    stream = next((s for s in data.get("streams", []) if s.get("codec_type") == "audio"), None)
    if not stream:
        raise RuntimeError("The file contains no audio stream")
    fmt = data.get("format", {})
    tags = {str(k).lower(): str(v) for k, v in {**fmt.get("tags", {}), **stream.get("tags", {})}.items()}
    bits = stream.get("bits_per_raw_sample") or stream.get("bits_per_sample") or 0
    try:
        bits = int(bits)
    except (TypeError, ValueError):
        bits = 0
    return {
        "codec": stream.get("codec_name", "unknown"),
        "container": fmt.get("format_name", "unknown").split(",")[0],
        "duration": float(fmt.get("duration") or stream.get("duration") or 0),
        "bitrate": int(float(fmt.get("bit_rate") or stream.get("bit_rate") or 0)),
        "sampleRate": int(stream.get("sample_rate") or 0),
        "bitDepth": bits or None,
        "channels": int(stream.get("channels") or 2),
        "title": tags.get("title"), "artist": tags.get("artist"),
        "album": tags.get("album"), "genre": tags.get("genre"),
        "year": (tags.get("date") or tags.get("year") or "")[:4] or None,
    }


@app.function(image=image, volumes={"/data": volume}, secrets=[secret], timeout=3600)
def convert_to_alac(source_path: str, destination_path: str, already_alac: bool) -> None:
    """Lossless subfunction: ALAC is preserved; every other lossless codec becomes ALAC."""
    reload_volume()
    temporary = destination_path + ".partial.m4a"
    if already_alac:
        run_ffmpeg(["-i", source_path, "-map", "0:a:0", "-c:a", "copy", "-movflags", "+faststart", temporary])
    else:
        run_ffmpeg(["-i", source_path, "-map", "0:a:0", "-vn", "-c:a", "alac", "-movflags", "+faststart", temporary])
    os.replace(temporary, destination_path)
    commit_volume()


@app.function(image=image, volumes={"/data": volume}, secrets=[secret], timeout=3600)
def convert_lossy(source_path: str, destination_path: str) -> None:
    """Lossy subfunction: normalizes every lossy source to 512 kbps AAC in M4A."""
    reload_volume()
    temporary = destination_path + ".partial.m4a"
    run_ffmpeg([
        "-i", source_path, "-map", "0:a:0", "-vn", "-c:a", "aac", "-b:a", "512k",
        "-ar", "48000", "-movflags", "+faststart", temporary,
    ])
    os.replace(temporary, destination_path)
    commit_volume()


@app.function(image=image, volumes={"/data": volume}, secrets=[secret], timeout=3600)
def create_playback_copy(source_path: str, destination_path: str) -> None:
    """Compatibility subfunction: creates a seekable AAC M4A fallback for non-ALAC browsers."""
    reload_volume()
    if not Path(destination_path).exists():
        temporary = destination_path + f".{uuid.uuid4().hex}.partial.m4a"
        run_ffmpeg([
            "-i", source_path, "-map", "0:a:0", "-vn", "-c:a", "aac", "-b:a", "256k",
            "-movflags", "+faststart", temporary,
        ])
        os.replace(temporary, destination_path)
        commit_volume()


@app.function(image=image, volumes={"/data": volume}, secrets=[secret], timeout=3600)
def process_upload(job_id: str, track_id: str, source_path: str, original_filename: str) -> None:
    """Import orchestrator. Conversion and probing run in their own Modal functions."""
    reload_volume()
    try:
        with connect() as db:
            db.execute("UPDATE jobs SET status='probing', updated_at=? WHERE id=?", (iso(), job_id))
        commit_volume()
        metadata = probe_media.remote(source_path)
        lossless = metadata["codec"].lower() in LOSSLESS_CODECS
        destination = str(AUDIO_DIR / f"{track_id}.m4a")
        with connect() as db:
            db.execute("UPDATE jobs SET status='converting', updated_at=? WHERE id=?", (iso(), job_id))
        commit_volume()
        if lossless:
            convert_to_alac.remote(source_path, destination, metadata["codec"].lower() == "alac")
        else:
            convert_lossy.remote(source_path, destination)
        # The converter committed from another container; reload to see its file.
        # Deliberately not reload_volume(): a failed reload should fail the job visibly.
        volume.reload()
        stored = probe_media.remote(destination)
        raw_title = Path(original_filename).stem
        split = raw_title.split(" - ", 1)
        title = metadata["title"] or (split[1] if len(split) == 2 else raw_title)
        artist = metadata["artist"] or (split[0] if len(split) == 2 else "Unknown Artist")
        year = None
        if metadata["year"] and str(metadata["year"]).isdigit():
            year = int(metadata["year"])
        accents = ["#fa3155", "#7c5cff", "#00a889", "#3478f6", "#e87924", "#d64cb8"]
        accent = accents[int(track_id.replace("-", "")[:8], 16) % len(accents)]
        now = iso()
        with connect() as db:
            db.execute(
                """INSERT INTO tracks (
                    id,title,artist,album,genre,year,duration,codec,container,bitrate,
                    sample_rate,bit_depth,channels,file_size,storage_key,artwork,accent,
                    lossless,source,play_count,created_at,updated_at
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    track_id, title, artist, metadata["album"] or "Singles",
                    metadata["genre"] or "Unclassified", year, stored["duration"],
                    "alac" if lossless else "aac", "m4a", stored["bitrate"],
                    stored["sampleRate"], stored["bitDepth"], stored["channels"],
                    Path(destination).stat().st_size, destination, None, accent,
                    int(lossless), "modal", 0, now, now,
                ),
            )
            db.execute("UPDATE jobs SET status='complete', updated_at=?, error=NULL WHERE id=?", (now, job_id))
        Path(source_path).unlink(missing_ok=True)
        commit_volume()
        if verbose():
            log.info("Import complete track=%s lossless=%s codec=%s", track_id, lossless, stored["codec"])
    except Exception as error:
        log.exception("Import failed job=%s", job_id)
        with connect() as db:
            db.execute("UPDATE jobs SET status='failed', error=?, updated_at=? WHERE id=?", (str(error)[:5000], iso(), job_id))
        commit_volume()


def ranged_file(path: Path, range_header: str | None, media_type: str, extra_headers: dict[str, str] | None = None) -> StreamingResponse:
    size = path.stat().st_size
    start, end, status = 0, size - 1, 200
    if range_header:
        match = re.match(r"bytes=(\d*)-(\d*)", range_header)
        if match:
            left, right = match.groups()
            if not left and right:
                start = max(0, size - int(right))
            else:
                start = int(left or 0)
                if right:
                    end = min(size - 1, int(right))
            status = 206
    if start >= size or end < start:
        raise HTTPException(416, "Requested range not satisfiable", {"Content-Range": f"bytes */{size}"})

    def reader() -> Generator[bytes, None, None]:
        remaining = end - start + 1
        with path.open("rb") as handle:
            handle.seek(start)
            while remaining:
                chunk = handle.read(min(256 * 1024, remaining))
                if not chunk:
                    break
                remaining -= len(chunk)
                yield chunk

    headers = {
        "Accept-Ranges": "bytes", "Content-Length": str(end - start + 1),
        "Cache-Control": "private, no-cache", **(extra_headers or {}),
    }
    if status == 206:
        headers["Content-Range"] = f"bytes {start}-{end}/{size}"
    return StreamingResponse(reader(), status_code=status, media_type=media_type, headers=headers)


def create_web_app() -> FastAPI:
    init_db()
    web = FastAPI(title="Nameless Music+ API", version="1.0.0", docs_url=None, redoc_url=None)
    origins = [origin.strip() for origin in os.environ.get("NAMELESS_ALLOWED_ORIGINS", "*").split(",") if origin.strip()]
    web.add_middleware(
        CORSMiddleware, allow_origins=origins, allow_credentials=origins != ["*"],
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Range", "X-Nameless-Verbose"],
        expose_headers=["Content-Range", "Accept-Ranges", "X-Nameless-Codec", "X-Nameless-Transcoded"],
    )

    @web.exception_handler(sqlite3.IntegrityError)
    async def integrity_error(_: Request, error: sqlite3.IntegrityError) -> JSONResponse:
        return JSONResponse({"error": str(error)}, status_code=409)

    @web.get("/")
    def root() -> dict[str, Any]:
        return {"name": "Nameless Music+", "status": "online", "backend": "modal", "time": iso()}

    @web.get("/health")
    def health() -> dict[str, Any]:
        return {"ok": True, "backend": "modal", "time": iso()}

    @web.post("/auth/login")
    def login(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
        username = str(payload.get("username", "")).strip().lower()
        password = str(payload.get("password", ""))
        with connect() as db:
            row = db.execute("SELECT * FROM users WHERE username=?", (username,)).fetchone()
            if not row or not verify_password(password, row["password_hash"]):
                raise HTTPException(401, "Invalid username or password")
            if not row["active"] or (row["expires_at"] and row["expires_at"] <= iso()):
                raise HTTPException(401, "Invalid username or password")
            token = secrets.token_urlsafe(32)
            now = iso()
            expires = iso(utcnow() + timedelta(days=SESSION_DAYS))
            db.execute("DELETE FROM sessions WHERE expires_at<=?", (now,))
            db.execute("INSERT INTO sessions VALUES (?,?,?,?)", (token_hash(token), row["id"], expires, now))
            db.execute("UPDATE users SET last_login_at=? WHERE id=?", (now, row["id"]))
            row = db.execute("SELECT * FROM users WHERE id=?", (row["id"],)).fetchone()
        commit_volume()
        return {"token": token, "user": public_user(row)}

    @web.get("/auth/me")
    def me(user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
        return {"user": user, "mode": "modal"}

    @web.post("/auth/logout")
    def logout(authorization: str | None = Header(default=None), _: dict[str, Any] = Depends(current_user)) -> dict[str, bool]:
        token = authorization.split(" ", 1)[1] if authorization else ""
        with connect() as db:
            db.execute("DELETE FROM sessions WHERE token_hash=?", (token_hash(token),))
        commit_volume()
        return {"ok": True}

    @web.get("/library")
    def library(user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
        with connect() as db:
            track_rows = db.execute("SELECT * FROM tracks ORDER BY created_at DESC").fetchall()
            favorite_rows = db.execute("SELECT track_id FROM favorites WHERE user_id=?", (user["id"],)).fetchall()
            history_rows = db.execute("SELECT * FROM plays WHERE user_id=? ORDER BY played_at DESC LIMIT 100", (user["id"],)).fetchall()
            pref = db.execute("SELECT payload FROM preferences WHERE user_id=?", (user["id"],)).fetchone()
        return {
            "tracks": [public_track(row) for row in track_rows],
            "favorites": [row["track_id"] for row in favorite_rows],
            "history": [{"id": r["id"], "trackId": r["track_id"], "seconds": r["seconds"], "playedAt": r["played_at"]} for r in history_rows],
            "preferences": json.loads(pref["payload"]) if pref else {},
            "mode": "modal", "user": user, "serverTime": iso(),
        }

    @web.post("/upload", status_code=202)
    def upload(file: UploadFile = File(...), user: dict[str, Any] = Depends(admin_user)) -> dict[str, Any]:
        suffix = Path(file.filename or "audio").suffix.lower()
        if len(suffix) > 12 or not re.match(r"^\.[a-z0-9]+$", suffix):
            raise HTTPException(400, "Unsupported filename extension")
        job_id, track_id = str(uuid.uuid4()), str(uuid.uuid4())
        source_path = INCOMING_DIR / f"{track_id}{suffix}"
        size = 0
        with source_path.open("wb") as destination:
            while chunk := file.file.read(1024 * 1024):
                size += len(chunk)
                destination.write(chunk)
        if not size:
            source_path.unlink(missing_ok=True)
            raise HTTPException(400, "The uploaded file is empty")
        now = iso()
        with connect() as db:
            db.execute(
                "INSERT INTO jobs VALUES (?,?,?,?,?,?,?,?)",
                (job_id, user["id"], track_id, file.filename or "audio", "queued", None, now, now),
            )
        commit_volume()
        process_upload.spawn(job_id, track_id, str(source_path), file.filename or "audio")
        return {"jobId": job_id, "trackId": track_id, "status": "queued", "mode": "modal"}

    @web.get("/jobs/{job_id}")
    def job(job_id: str, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
        reload_volume()
        with connect() as db:
            row = db.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
            track = db.execute("SELECT * FROM tracks WHERE id=?", (row["track_id"],)).fetchone() if row else None
        if not row or (row["user_id"] != user["id"] and user["role"] != "admin"):
            raise HTTPException(404, "Import job not found")
        return {
            "id": row["id"], "trackId": row["track_id"], "filename": row["filename"],
            "status": row["status"], "error": row["error"],
            "track": public_track(track) if track else None,
        }

    @web.get("/stream/{track_id}")
    def stream(
        track_id: str, request: Request, profile: str = Query(default="aac"),
        verbose_log: bool = Query(default=False, alias="verbose"),
        _: dict[str, Any] = Depends(current_user),
    ) -> StreamingResponse:
        reload_volume()
        with connect() as db:
            row = db.execute("SELECT * FROM tracks WHERE id=?", (track_id,)).fetchone()
        if not row or not row["storage_key"]:
            raise HTTPException(404, "Track not found")
        source = Path(row["storage_key"])
        transcoded = False
        if row["lossless"] and profile != "alac":
            destination = CACHE_DIR / f"{track_id}.aac256.m4a"
            if not destination.exists():
                if verbose(verbose_log):
                    log.info("Building ALAC compatibility copy track=%s", track_id)
                create_playback_copy.remote(str(source), str(destination))
                reload_volume()
            source = destination
            transcoded = True
        range_header = request.headers.get("range")
        headers = {
            "X-Nameless-Codec": "AAC" if transcoded or not row["lossless"] else "ALAC",
            "X-Nameless-Transcoded": "1" if transcoded else "0",
        }
        return ranged_file(source, range_header, "audio/mp4", headers)

    @web.post("/tracks/{track_id}/favorite")
    def favorite(track_id: str, payload: dict[str, Any] = Body(...), user: dict[str, Any] = Depends(current_user)) -> dict[str, bool]:
        enabled = bool(payload.get("favorite"))
        with connect() as db:
            if enabled:
                db.execute("INSERT OR IGNORE INTO favorites VALUES (?,?,?)", (user["id"], track_id, iso()))
            else:
                db.execute("DELETE FROM favorites WHERE user_id=? AND track_id=?", (user["id"], track_id))
        commit_volume()
        return {"ok": True, "favorite": enabled}

    @web.patch("/tracks/{track_id}")
    def edit_track(track_id: str, payload: dict[str, Any] = Body(...), _: dict[str, Any] = Depends(admin_user)) -> dict[str, Any]:
        fields = {"title": "title", "artist": "artist", "album": "album", "genre": "genre", "year": "year"}
        changes = {column: payload[key] for key, column in fields.items() if key in payload}
        if not changes:
            raise HTTPException(400, "No metadata changes supplied")
        changes["updated_at"] = iso()
        assignments = ",".join(f"{column}=?" for column in changes)
        with connect() as db:
            db.execute(f"UPDATE tracks SET {assignments} WHERE id=?", (*changes.values(), track_id))
            row = db.execute("SELECT * FROM tracks WHERE id=?", (track_id,)).fetchone()
        commit_volume()
        if not row:
            raise HTTPException(404, "Track not found")
        return {"track": public_track(row)}

    @web.delete("/tracks/{track_id}")
    def delete_track(track_id: str, _: dict[str, Any] = Depends(admin_user)) -> dict[str, bool]:
        with connect() as db:
            row = db.execute("SELECT storage_key FROM tracks WHERE id=?", (track_id,)).fetchone()
            if not row:
                raise HTTPException(404, "Track not found")
            db.execute("DELETE FROM tracks WHERE id=?", (track_id,))
        for path in (Path(row["storage_key"]), CACHE_DIR / f"{track_id}.aac256.m4a"):
            path.unlink(missing_ok=True)
        commit_volume()
        return {"ok": True}

    @web.post("/plays")
    def play(payload: dict[str, Any] = Body(...), user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
        track_id = str(payload.get("trackId", ""))
        seconds = max(0, int(payload.get("seconds", 0)))
        play_id, played_at = str(uuid.uuid4()), iso()
        with connect() as db:
            if not db.execute("SELECT 1 FROM tracks WHERE id=?", (track_id,)).fetchone():
                raise HTTPException(404, "Track not found")
            db.execute("INSERT INTO plays VALUES (?,?,?,?,?)", (play_id, user["id"], track_id, seconds, played_at))
            db.execute("UPDATE tracks SET play_count=play_count+1 WHERE id=?", (track_id,))
        commit_volume()
        return {"ok": True, "history": {"id": play_id, "trackId": track_id, "seconds": seconds, "playedAt": played_at}}

    @web.patch("/preferences")
    def save_preferences(payload: dict[str, Any] = Body(...), user: dict[str, Any] = Depends(current_user)) -> dict[str, bool]:
        allowed = {key: payload[key] for key in ("volume", "shuffle", "repeat", "sort", "view", "verbose") if key in payload}
        with connect() as db:
            existing = db.execute("SELECT payload FROM preferences WHERE user_id=?", (user["id"],)).fetchone()
            merged = {**(json.loads(existing["payload"]) if existing else {}), **allowed}
            db.execute(
                """INSERT INTO preferences(user_id,payload,updated_at) VALUES (?,?,?)
                   ON CONFLICT(user_id) DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at""",
                (user["id"], json.dumps(merged), iso()),
            )
        commit_volume()
        return {"ok": True}

    @web.get("/guests")
    def guests(_: dict[str, Any] = Depends(admin_user)) -> dict[str, Any]:
        with connect() as db:
            rows = db.execute("SELECT * FROM users WHERE role!='admin' ORDER BY created_at DESC").fetchall()
        return {"guests": [public_user(row) for row in rows]}

    @web.post("/guests", status_code=201)
    def create_guest(payload: dict[str, Any] = Body(...), _: dict[str, Any] = Depends(admin_user)) -> dict[str, Any]:
        username = str(payload.get("username", "")).strip().lower()
        if not re.fullmatch(r"[a-z0-9._-]{3,32}", username):
            raise HTTPException(400, "Use 3–32 lowercase letters, numbers, dots, dashes, or underscores")
        password = str(payload.get("password") or f"nm-{secrets.token_urlsafe(12)}")
        if len(password) < 10:
            raise HTTPException(400, "Guest passwords must contain at least 10 characters")
        days = max(0, min(3650, int(payload.get("expiresDays", 0))))
        expires = iso(utcnow() + timedelta(days=days)) if days else None
        guest_id = str(uuid.uuid4())
        with connect() as db:
            db.execute(
                "INSERT INTO users VALUES (?,?,?,?,?,?,?,?)",
                (guest_id, username, hash_password(password), "guest", 1, expires, None, iso()),
            )
            row = db.execute("SELECT * FROM users WHERE id=?", (guest_id,)).fetchone()
        commit_volume()
        return {"guest": {**public_user(row), "password": password}}

    @web.patch("/guests/{guest_id}")
    def update_guest(guest_id: str, payload: dict[str, Any] = Body(...), _: dict[str, Any] = Depends(admin_user)) -> dict[str, Any]:
        with connect() as db:
            row = db.execute("SELECT * FROM users WHERE id=? AND role='guest'", (guest_id,)).fetchone()
            if not row:
                raise HTTPException(404, "Guest not found")
            active = int(payload.get("active", bool(row["active"])))
            expires = row["expires_at"]
            if "expiresDays" in payload:
                days = max(0, int(payload["expiresDays"]))
                expires = iso(utcnow() + timedelta(days=days)) if days else None
            db.execute("UPDATE users SET active=?,expires_at=? WHERE id=?", (active, expires, guest_id))
            if not active:
                db.execute("DELETE FROM sessions WHERE user_id=?", (guest_id,))
            row = db.execute("SELECT * FROM users WHERE id=?", (guest_id,)).fetchone()
        commit_volume()
        return {"guest": public_user(row)}

    @web.delete("/guests/{guest_id}")
    def delete_guest(guest_id: str, _: dict[str, Any] = Depends(admin_user)) -> dict[str, bool]:
        with connect() as db:
            cursor = db.execute("DELETE FROM users WHERE id=? AND role='guest'", (guest_id,))
            if not cursor.rowcount:
                raise HTTPException(404, "Guest not found")
        commit_volume()
        return {"ok": True}

    return web


@app.function(image=image, volumes={"/data": volume}, secrets=[secret], timeout=3600)
@modal.concurrent(max_inputs=100)
@modal.asgi_app()
def api() -> FastAPI:
    return create_web_app()
