import secrets
import sqlite3
from pathlib import Path

from flask import current_app, g

SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS projects (
    scope TEXT PRIMARY KEY, mode TEXT NOT NULL, project_id TEXT NOT NULL, cloud TEXT
);
CREATE TABLE IF NOT EXISTS accounts (
    username TEXT PRIMARY KEY, password_hash TEXT NOT NULL,
    scope TEXT NOT NULL REFERENCES projects(scope)
);
CREATE TABLE IF NOT EXISTS mock_vms (
    id TEXT PRIMARY KEY, scope TEXT NOT NULL REFERENCES projects(scope),
    name TEXT NOT NULL, flavor TEXT NOT NULL, image TEXT NOT NULL, network TEXT NOT NULL,
    status TEXT NOT NULL, created_at TEXT
);
CREATE TABLE IF NOT EXISTS ledger (
    scope TEXT NOT NULL REFERENCES projects(scope), vm_id TEXT NOT NULL, period TEXT NOT NULL,
    name TEXT NOT NULL, flavor TEXT NOT NULL, status TEXT NOT NULL,
    compute INTEGER NOT NULL, storage INTEGER NOT NULL, network INTEGER NOT NULL,
    PRIMARY KEY(scope, vm_id, period)
);
CREATE TABLE IF NOT EXISTS pricing_admins (
    username TEXT PRIMARY KEY REFERENCES accounts(username)
);
CREATE TABLE IF NOT EXISTS flavor_rates (
    mode TEXT NOT NULL, flavor TEXT NOT NULL, effective_hour TEXT NOT NULL,
    hourly_vnd INTEGER NOT NULL CHECK(hourly_vnd > 0),
    PRIMARY KEY(mode, flavor, effective_hour)
);
CREATE TABLE IF NOT EXISTS meter_samples (
    scope TEXT NOT NULL REFERENCES projects(scope), vm_id TEXT NOT NULL,
    name TEXT NOT NULL, status TEXT NOT NULL, observed INTEGER NOT NULL,
    active_seconds INTEGER NOT NULL, shutoff_seconds INTEGER NOT NULL,
    PRIMARY KEY(scope, vm_id)
);
CREATE TABLE IF NOT EXISTS invoiced_charges (
    scope TEXT NOT NULL, vm_id TEXT NOT NULL, period TEXT NOT NULL, invoice_id TEXT NOT NULL,
    PRIMARY KEY(scope, vm_id, period),
    FOREIGN KEY(scope, vm_id, period) REFERENCES ledger(scope, vm_id, period)
);
CREATE TABLE IF NOT EXISTS portal_state (
    scope TEXT PRIMARY KEY REFERENCES projects(scope), payload TEXT NOT NULL
);
"""


def db():
    if 'db' not in g:
        conn = sqlite3.connect(current_app.config['DB_PATH'], timeout=15)
        conn.row_factory = sqlite3.Row
        conn.execute('PRAGMA foreign_keys=ON')
        conn.execute('PRAGMA busy_timeout=15000')
        g.db = conn
    return g.db


def init_storage(app):
    url = app.config['DATABASE_URL']
    if not url.startswith('sqlite:///'):
        raise ValueError('DATABASE_URL phải dùng sqlite:/// cho bản demo.')
    path = Path(url.removeprefix('sqlite:///'))
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        path.touch(mode=0o600, exist_ok=False)
    except FileExistsError:
        pass
    app.config['DB_PATH'] = path

    @app.teardown_appcontext
    def close_db(error):
        conn = g.pop('db', None)
        if conn is not None:
            conn.close()

    with app.app_context(), db():
        db().execute('PRAGMA journal_mode=WAL')
        db().executescript(SCHEMA)
        cols = {row['name'] for row in db().execute('PRAGMA table_info(mock_vms)')}
        if 'created_at' not in cols:
            db().execute('ALTER TABLE mock_vms ADD COLUMN created_at TEXT')
        db().execute(
            "INSERT OR IGNORE INTO settings(key, value) VALUES ('session_key', ?)",
            (secrets.token_hex(32),),
        )
        app.secret_key = db().execute("SELECT value FROM settings WHERE key='session_key'").fetchone()[0]
