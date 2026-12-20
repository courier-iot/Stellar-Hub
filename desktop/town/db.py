"""SQLite storage for the town. One file holds the resident's whole mind."""
import json
import os
import sqlite3
import threading

SCHEMA = """
CREATE TABLE IF NOT EXISTS memories(
    id INTEGER PRIMARY KEY, ts REAL, kind TEXT, building TEXT,
    content TEXT, importance INTEGER DEFAULT 3);
CREATE TABLE IF NOT EXISTS requests(
    id INTEGER PRIMARY KEY, ts REAL, kind TEXT, content TEXT, reason TEXT,
    status TEXT DEFAULT 'pending', reply TEXT, replied_ts REAL);
CREATE TABLE IF NOT EXISTS letters(
    id INTEGER PRIMARY KEY, ts REAL, sender TEXT, content TEXT, read INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS library(
    id INTEGER PRIMARY KEY, ts REAL, topic TEXT, summary TEXT, source TEXT);
CREATE TABLE IF NOT EXISTS turns(
    id INTEGER PRIMARY KEY, ts REAL, building TEXT, action TEXT, thought TEXT, result TEXT);
CREATE TABLE IF NOT EXISTS state(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS live(id INTEGER PRIMARY KEY, ts REAL, turn INTEGER, kind TEXT, text TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS events(
    id INTEGER PRIMARY KEY, ts REAL, kind TEXT, ref_id INTEGER, title TEXT, body TEXT);
CREATE TABLE IF NOT EXISTS ledger(
    id INTEGER PRIMARY KEY, ts REAL, amount INTEGER, reason TEXT);
CREATE TABLE IF NOT EXISTS plants(
    id INTEGER PRIMARY KEY, species TEXT, nickname TEXT, planted_ts REAL, last_water REAL, last_feed REAL,
    light TEXT, health REAL DEFAULT 100, growth REAL DEFAULT 0, stage TEXT DEFAULT 'seed',
    alive INTEGER DEFAULT 1, updated_ts REAL, bloomed INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS broadcasts(id INTEGER PRIMARY KEY, ts REAL, text TEXT);
CREATE TABLE IF NOT EXISTS audio(id INTEGER PRIMARY KEY, ts REAL, kind TEXT, title TEXT, text TEXT, ref INTEGER, file TEXT, status TEXT);
CREATE TABLE IF NOT EXISTS album(id INTEGER PRIMARY KEY, ts REAL, day TEXT, title TEXT, caption TEXT, place TEXT);
CREATE TABLE IF NOT EXISTS gifts(id INTEGER PRIMARY KEY, ts REAL, kind TEXT, ref TEXT, title TEXT, note TEXT, text TEXT);
CREATE TABLE IF NOT EXISTS pets(id INTEGER PRIMARY KEY, name TEXT, species TEXT, born REAL, lifespan_days REAL,
    energy REAL, hunger REAL, happiness REAL, health REAL, strain REAL, status TEXT, job TEXT, shifts INTEGER,
    runs_today INTEGER, run_day TEXT, last_run REAL, rest_until REAL, critical_since REAL, updated REAL);
CREATE TABLE IF NOT EXISTS goals(id INTEGER PRIMARY KEY, ts REAL, week TEXT, kind TEXT, ref TEXT, title TEXT, text TEXT,
    tests TEXT, source TEXT, status TEXT, attempts INTEGER DEFAULT 0, result TEXT, last_code TEXT);
CREATE TABLE IF NOT EXISTS training_review(src TEXT, ref INTEGER, status TEXT, corrected TEXT, note TEXT, ts REAL,
    PRIMARY KEY(src, ref));
CREATE TABLE IF NOT EXISTS corrections(id INTEGER PRIMARY KEY, ts REAL, wrong TEXT, right TEXT, question TEXT);
CREATE TABLE IF NOT EXISTS exam(id INTEGER PRIMARY KEY, ts REAL, question TEXT, expect TEXT);
CREATE TABLE IF NOT EXISTS memory_words(word TEXT, mid INTEGER, PRIMARY KEY(word, mid)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS devices(id INTEGER PRIMARY KEY, name TEXT, token_hash TEXT UNIQUE, role TEXT, status TEXT,
    created REAL, last_seen REAL, platform TEXT);
CREATE TABLE IF NOT EXISTS skills(id INTEGER PRIMARY KEY, ts REAL, kind TEXT, title TEXT, tags TEXT, content TEXT);
CREATE TABLE IF NOT EXISTS machines(id INTEGER PRIMARY KEY, ts REAL, kind TEXT, design TEXT, condition REAL, last_maint REAL);
CREATE TABLE IF NOT EXISTS plans(id INTEGER PRIMARY KEY, ts REAL, kind TEXT, title TEXT, plan TEXT);
CREATE TABLE IF NOT EXISTS museum(id INTEGER PRIMARY KEY, ts REAL, set_id TEXT);
CREATE TABLE IF NOT EXISTS monitor(id INTEGER PRIMARY KEY, ts REAL, track TEXT, level TEXT, title TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS pet_log(id INTEGER PRIMARY KEY, ts REAL, pet_id INTEGER, text TEXT);
CREATE TABLE IF NOT EXISTS visits(id INTEGER PRIMARY KEY, ts REAL, visitor TEXT, building TEXT, talk TEXT, learned TEXT);
CREATE TABLE IF NOT EXISTS chapters(
    id INTEGER PRIMARY KEY, ts REAL, title TEXT, text TEXT, from_ts REAL, to_ts REAL);
CREATE TABLE IF NOT EXISTS expeditions(
    id INTEGER PRIMARY KEY, ts REAL, topic TEXT, hours REAL, return_ts REAL, legs TEXT,
    notes TEXT DEFAULT '', report TEXT, status TEXT DEFAULT 'away');
CREATE TABLE IF NOT EXISTS paintings(
    id INTEGER PRIMARY KEY, ts REAL, title TEXT, about TEXT, size INTEGER, rows TEXT, hung TEXT, hung_ts REAL);
CREATE TABLE IF NOT EXISTS writings(id INTEGER PRIMARY KEY, ts REAL, kind TEXT, title TEXT, text TEXT);
CREATE TABLE IF NOT EXISTS projects(id INTEGER PRIMARY KEY, ts REAL, title TEXT, kind TEXT, hope TEXT, place TEXT,
    stages TEXT, current INTEGER, status TEXT, last_work REAL, finished REAL, payoff TEXT);
CREATE TABLE IF NOT EXISTS compositions(
    id INTEGER PRIMARY KEY, ts REAL, title TEXT, mood TEXT, melody TEXT, bass TEXT, bpm INTEGER, wave TEXT, seconds REAL);
CREATE TABLE IF NOT EXISTS quizzes(
    id INTEGER PRIMARY KEY, ts REAL, topic TEXT, note_id INTEGER, questions TEXT, interval_days REAL,
    due_ts REAL, mastery INTEGER, attempts INTEGER);
CREATE TABLE IF NOT EXISTS digests(id INTEGER PRIMARY KEY, ts REAL, week TEXT, text TEXT);
CREATE TABLE IF NOT EXISTS auctions(
    id INTEGER PRIMARY KEY, ts REAL, curio TEXT, reserve INTEGER, end_ts REAL, best_bid INTEGER, status TEXT);
CREATE TABLE IF NOT EXISTS trades(id INTEGER PRIMARY KEY, ts REAL, kind TEXT, detail TEXT, credits INTEGER);
CREATE TABLE IF NOT EXISTS milestones(key TEXT PRIMARY KEY, ts REAL, title TEXT, reward INTEGER);
CREATE TABLE IF NOT EXISTS programs(
    id INTEGER PRIMARY KEY, ts REAL, name TEXT, description TEXT, code TEXT,
    status TEXT DEFAULT 'awaiting_approval', output TEXT, exit_code INTEGER, request_id INTEGER);
"""

# Columns added after v0.3.0. Existing databases get them on startup.
MIGRATIONS = [
    "ALTER TABLE pets ADD COLUMN xp REAL DEFAULT 0",
    "ALTER TABLE memories ADD COLUMN archived INTEGER DEFAULT 0",
    "ALTER TABLE requests ADD COLUMN building TEXT",
    "ALTER TABLE requests ADD COLUMN extra TEXT",
    "ALTER TABLE requests ADD COLUMN to_user TEXT",
    "ALTER TABLE goals ADD COLUMN by_user TEXT",
]


class DB:
    def __init__(self, path):
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        self.lock = threading.RLock()
        self.conn = sqlite3.connect(path, check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self.conn.executescript(SCHEMA)
        for sql in MIGRATIONS:
            try:
                self.conn.execute(sql)
            except sqlite3.OperationalError:
                pass  # column already exists
        self.conn.commit()

    def q(self, sql, args=()):
        with self.lock:
            rows = [dict(r) for r in self.conn.execute(sql, args).fetchall()]
            return rows

    def x(self, sql, args=()):
        with self.lock:
            cur = self.conn.execute(sql, args)
            self.conn.commit()
            return cur.lastrowid

    def many(self, sql, rows):
        with self.lock:
            self.conn.executemany(sql, rows)
            self.conn.commit()

    def get(self, key, default=None):
        rows = self.q("SELECT value FROM state WHERE key=?", (key,))
        return json.loads(rows[0]["value"]) if rows else default

    def set(self, key, value):
        self.x("INSERT OR REPLACE INTO state(key, value) VALUES(?, ?)", (key, json.dumps(value)))
