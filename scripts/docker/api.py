import os
import json
import sqlite3
import hashlib
from contextlib import contextmanager
from datetime import datetime
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Optional, List
import uvicorn

app = FastAPI(title="LogGuardian API", version="3.0.0")

# ============================================================================
# 🔒 CORS — Docker / Kubernetes
# ============================================================================
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)

# ============================================================================
# 🗄️ SQLITE — INITIALISATION
# ============================================================================
DB_PATH = os.getenv("DB_PATH", "logguardian.db")

def get_connection():
    """Retourne une connexion SQLite avec foreign keys activées."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row          # accès par nom de colonne
    conn.execute("PRAGMA foreign_keys = ON")
    return conn

@contextmanager
def db():
    """Context manager : ouvre, commit/rollback, ferme automatiquement."""
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

def hash_password(password: str) -> str:
    """Hash SHA-256 simple (remplacez par bcrypt en production)."""
    return hashlib.sha256(password.encode()).hexdigest()

def init_db():
    """Crée les tables si elles n'existent pas encore."""
    with db() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id            INTEGER PRIMARY KEY AUTOINCREMENT,
                email         TEXT    UNIQUE NOT NULL,
                password_hash TEXT    NOT NULL,
                nom           TEXT,
                prenom        TEXT,
                telephone     TEXT,
                pays          TEXT,
                organisation  TEXT,
                societe       TEXT,
                date_naissance TEXT,
                genre         TEXT,
                created_at    TEXT    DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS predictions (
                id           INTEGER PRIMARY KEY AUTOINCREMENT,
                user_email   TEXT,
                log_line     TEXT    NOT NULL,
                dataset_type TEXT    DEFAULT 'HDFS',
                block_id     TEXT,
                prediction   INTEGER NOT NULL,
                confidence   REAL    NOT NULL,
                label        TEXT    NOT NULL,
                created_at   TEXT    DEFAULT (datetime('now')),
                FOREIGN KEY (user_email) REFERENCES users(email)
            );
        """)
    print(f"✅ Base SQLite initialisée : {DB_PATH}")

# Lance l'init au démarrage
init_db()

# ============================================================================
# 📦 MODÈLES PYDANTIC
# ============================================================================
class UserAuth(BaseModel):
    
    email: str
    password: str
    nom:            Optional[str] = None
    prenom:         Optional[str] = None
    telephone:      Optional[str] = None
    pays:           Optional[str] = None
    organisation:   Optional[str] = None
    societe:        Optional[str] = None
    date_naissance: Optional[str] = None
    genre:          Optional[str] = None
class ResetPasswordRequest(BaseModel):
    email:        Optional[str] = None
    telephone:    Optional[str] = None
    new_password: str
class LogInput(BaseModel):
    log_line: str = Field(..., alias="sequence")
    dataset_type: Optional[str] = "HDFS"
    block_id:     Optional[str] = None
    user_email:   Optional[str] = None   # facultatif — lie la prédiction à un compte

    class Config:
        populate_by_name = True

class HistoryQuery(BaseModel):
    user_email: Optional[str] = None
    limit:      Optional[int] = 50

# ============================================================================
# 🔑 ENDPOINTS AUTHENTIFICATION
# ============================================================================
@app.post("/api/register")
async def register(user: UserAuth):
    try:
        with db() as conn:
            conn.execute(
                """INSERT INTO users
                   (email, password_hash, nom, prenom, telephone, pays,
                    organisation, societe, date_naissance, genre)
                   VALUES (?,?,?,?,?,?,?,?,?,?)""",
                (
                    user.email,
                    hash_password(user.password),
                    user.nom, user.prenom, user.telephone, user.pays,
                    user.organisation, user.societe,
                    user.date_naissance, user.genre
                )
            )
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=400, detail="Cet email est déjà enregistré.")

    # Retourne le profil sans le hash
    safe_user = user.dict()
    safe_user.pop("password", None)
    return {"status": "success", "user": safe_user}


@app.post("/api/login")
async def login(user: UserAuth):
    with db() as conn:
        # Connexion par email OU par téléphone
        if user.email:
            row = conn.execute(
                "SELECT * FROM users WHERE email = ?", (user.email,)
            ).fetchone()
        elif user.telephone:
            row = conn.execute(
                "SELECT * FROM users WHERE telephone = ?", (user.telephone,)
            ).fetchone()
        else:
            raise HTTPException(status_code=400, detail="Email ou téléphone requis.")

    if not row or row["password_hash"] != hash_password(user.password):
        raise HTTPException(status_code=401, detail="Identifiants incorrects.")

    profile = dict(row)
    profile.pop("password_hash", None)
    return {"status": "success", "user": profile}

@app.post("/api/reset-password")
async def reset_password(data: ResetPasswordRequest):
    with db() as conn:
        # Recherche par email ou téléphone
        if data.email:
            user = conn.execute(
                "SELECT * FROM users WHERE email = ?", (data.email,)
            ).fetchone()
        elif data.telephone:
            user = conn.execute(
                "SELECT * FROM users WHERE telephone = ?", (data.telephone,)
            ).fetchone()
        else:
            raise HTTPException(status_code=400, detail="Email ou téléphone requis.")

        if not user:
            raise HTTPException(status_code=404, detail="Aucun compte associé.")

        # Mise à jour par email ou téléphone
        if data.email:
            conn.execute(
                "UPDATE users SET password_hash = ? WHERE email = ?",
                (hash_password(data.new_password), data.email)
            )
        else:
            conn.execute(
                "UPDATE users SET password_hash = ? WHERE telephone = ?",
                (hash_password(data.new_password), data.telephone)
            )

    return {"status": "success", "message": "Mot de passe mis à jour avec succès."}


# ============================================================================
# ✏️ MISE À JOUR DU PROFIL
# ============================================================================
class UserUpdate(BaseModel):
    email:          str
    password:       Optional[str] = None
    nom:            Optional[str] = None
    prenom:         Optional[str] = None
    telephone:      Optional[str] = None
    pays:           Optional[str] = None
    organisation:   Optional[str] = None
    societe:        Optional[str] = None
    date_naissance: Optional[str] = None
    genre:          Optional[str] = None

@app.put("/api/update-profile")
async def update_profile(data: UserUpdate):
    with db() as conn:
        user = conn.execute(
            "SELECT * FROM users WHERE email = ?", (data.email,)
        ).fetchone()
        if not user:
            raise HTTPException(status_code=404, detail="Utilisateur introuvable.")

        new_hash = hash_password(data.password) if data.password else user["password_hash"]

        conn.execute(
            """UPDATE users SET
               password_hash  = ?,
               nom            = COALESCE(?, nom),
               prenom         = COALESCE(?, prenom),
               telephone      = COALESCE(?, telephone),
               pays           = COALESCE(?, pays),
               organisation   = COALESCE(?, organisation),
               societe        = COALESCE(?, societe),
               date_naissance = COALESCE(?, date_naissance),
               genre          = COALESCE(?, genre)
             WHERE email = ?""",
            (
                new_hash,
                data.nom, data.prenom, data.telephone, data.pays,
                data.organisation, data.societe, data.date_naissance, data.genre,
                data.email
            )
        )

        updated = conn.execute(
            "SELECT * FROM users WHERE email = ?", (data.email,)
        ).fetchone()

    profile = dict(updated)
    profile.pop("password_hash", None)
    return {"status": "success", "user": profile}
# ============================================================================
# 🤖 ENDPOINT PRÉDICTION
# ============================================================================
@app.post("/predict")
async def predict(data: LogInput):
    line = str(data.log_line).lower()

    if "error" in line or "fail" in line or "eofexception" in line:
        prediction, confidence, label = 1, 0.98, "Critique"
    elif "warn" in line or "exception" in line:
        prediction, confidence, label = 1, 0.84, "Critique"
    else:
        prediction, confidence, label = 0, 0.96, "Normal"

    # Sauvegarde dans SQLite
    with db() as conn:
        conn.execute(
            """INSERT INTO predictions
               (user_email, log_line, dataset_type, block_id, prediction, confidence, label)
               VALUES (?,?,?,?,?,?,?)""",
            (
                data.user_email,
                data.log_line,
                data.dataset_type,
                data.block_id,
                prediction,
                confidence,
                label
            )
        )

    return {"prediction": prediction, "confidence": confidence, "label": label}


# ============================================================================
# 📜 ENDPOINT HISTORIQUE
# ============================================================================
@app.get("/api/history")
async def get_history(user_email: Optional[str] = None, limit: int = 50):
    """
    Retourne l'historique des prédictions.
    - Sans paramètre  → toutes les prédictions (limité à `limit`)
    - Avec user_email → seulement celles de cet utilisateur
    """
    with db() as conn:
        if user_email:
            rows = conn.execute(
                "SELECT * FROM predictions WHERE user_email = ? ORDER BY created_at DESC LIMIT ?",
                (user_email, limit)
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM predictions ORDER BY created_at DESC LIMIT ?",
                (limit,)
            ).fetchall()

    return {"status": "success", "history": [dict(r) for r in rows]}


@app.delete("/api/history/{prediction_id}")
async def delete_prediction(prediction_id: int):
    """Supprime une entrée de l'historique par son ID."""
    with db() as conn:
        result = conn.execute(
            "DELETE FROM predictions WHERE id = ?", (prediction_id,)
        )
    if result.rowcount == 0:
        raise HTTPException(status_code=404, detail="Prédiction introuvable.")
    return {"status": "success", "message": f"Prédiction #{prediction_id} supprimée."}


@app.delete("/api/history/clear")
async def clear_history(user_email: Optional[str] = None):
    """Vide tout l'historique (optionnellement filtré par utilisateur)."""
    with db() as conn:
        if user_email:
            conn.execute("DELETE FROM predictions WHERE user_email = ?", (user_email,))
        else:
            conn.execute("DELETE FROM predictions")
    return {"status": "success", "message": "Historique vidé."}


# ============================================================================
# 👥 ENDPOINT ADMIN UTILISATEURS
# ============================================================================
@app.get("/api/users")
async def list_users():
    """Liste tous les utilisateurs (sans les mots de passe)."""
    with db() as conn:
        rows = conn.execute(
            "SELECT id, email, nom, prenom, organisation, pays, created_at FROM users ORDER BY created_at DESC"
        ).fetchall()
    return {"status": "success", "users": [dict(r) for r in rows]}


# ============================================================================
# 🩺 HEALTH CHECK
# ============================================================================
@app.get("/health")
@app.get("/api/status")
async def health():
    # Vérifie aussi que la DB répond
    with db() as conn:
        user_count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        pred_count = conn.execute("SELECT COUNT(*) FROM predictions").fetchone()[0]
    return {
        "status": "healthy",
        "db": DB_PATH,
        "users": user_count,
        "predictions": pred_count
    }


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)