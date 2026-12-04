// db.js — Sets up the SQLite database for PKtrack
// Uses Node's built-in SQLite module (Node 22.13+), so no extra install is needed.
const { DatabaseSync } = require("node:sqlite");
const fs = require("fs");
const path = require("path");

// The database file lives in the "data" folder (created if missing)
const dataDir = path.join(__dirname, "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir);
}

const db = new DatabaseSync(process.env.DB_FILE || path.join(dataDir, "pktrack.db"));

// Make SQLite enforce the FOREIGN KEY rules below
db.exec("PRAGMA foreign_keys = ON;");

// A "set" is one Pokémon with its build. Teams and matches both store sets,
// so they share these columns. moves and stat_points are saved as JSON text:
//   moves:       ["protect", "earthquake"]
//   stat_points: {"hp":2,"atk":32,"def":0,"spa":0,"spd":0,"spe":32}
const SET_COLUMNS = `
    slot        INTEGER NOT NULL,              -- order in the team, 0-5
    pokemon     TEXT    NOT NULL,              -- e.g. "garchomp"
    pokemon_id  INTEGER NOT NULL,              -- PokeAPI id, used for the sprite
    nature      TEXT    NOT NULL DEFAULT '',
    item        TEXT    NOT NULL DEFAULT '',
    ability     TEXT    NOT NULL DEFAULT '',
    moves       TEXT    NOT NULL DEFAULT '[]',
    stat_points TEXT    NOT NULL DEFAULT '{}'
`;

// Create the tables the first time the server runs
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    email         TEXT    NOT NULL,
    password_hash TEXT    NOT NULL,
    created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  -- A user's saved teams (up to 6 Pokémon each)
  CREATE TABLE IF NOT EXISTS teams (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       TEXT    NOT NULL,
    notes      TEXT    NOT NULL DEFAULT '',
    created_at TEXT    NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS team_members (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    ${SET_COLUMNS}
  );

  -- Logged battles
  CREATE TABLE IF NOT EXISTS matches (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    team_id    INTEGER REFERENCES teams(id) ON DELETE SET NULL,  -- saved team used, if any
    result     TEXT    NOT NULL CHECK (result IN ('win', 'loss')),
    opponent   TEXT    NOT NULL DEFAULT '',
    notes      TEXT    NOT NULL DEFAULT '',
    played_on  TEXT    NOT NULL,              -- YYYY-MM-DD
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  -- The Pokémon used in each match. This is a copy, so editing a team later
  -- doesn't change the history of old matches.
  CREATE TABLE IF NOT EXISTS match_pokemon (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    ${SET_COLUMNS}
  );

  -- Forum: shared teams. team_json is a snapshot of the team when it was shared.
  CREATE TABLE IF NOT EXISTS forum_posts (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title      TEXT    NOT NULL,
    body       TEXT    NOT NULL DEFAULT '',
    team_name  TEXT    NOT NULL,
    team_json  TEXT    NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS forum_comments (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id    INTEGER NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body       TEXT    NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  -- One row per user who liked a post (the PRIMARY KEY stops double likes)
  CREATE TABLE IF NOT EXISTS forum_likes (
    post_id INTEGER NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (post_id, user_id)
  );

  CREATE INDEX IF NOT EXISTS idx_teams_user ON teams(user_id);
  CREATE INDEX IF NOT EXISTS idx_team_members_team ON team_members(team_id);
  CREATE INDEX IF NOT EXISTS idx_matches_user ON matches(user_id);
  CREATE INDEX IF NOT EXISTS idx_match_pokemon_match ON match_pokemon(match_id);
  CREATE INDEX IF NOT EXISTS idx_comments_post ON forum_comments(post_id);
`);

// ── Upgrade databases made by the first version of PKtrack ─────────
// Version 1 stored one Pokémon per match in matches.pokemon / pokemon_id.
// Move those into match_pokemon so old matches keep their Pokémon.
const matchColumns = db.prepare("PRAGMA table_info(matches)").all().map((c) => c.name);
if (matchColumns.includes("pokemon")) {
  db.exec("BEGIN");
  try {
    db.exec(`
      INSERT INTO match_pokemon (match_id, slot, pokemon, pokemon_id)
        SELECT id, 0, pokemon, pokemon_id FROM matches;
      ALTER TABLE matches DROP COLUMN pokemon;
      ALTER TABLE matches DROP COLUMN pokemon_id;
    `);
    if (!matchColumns.includes("team_id")) {
      db.exec("ALTER TABLE matches ADD COLUMN team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL");
    }
    db.exec("COMMIT");
    console.log("Database upgraded: old matches now support multiple Pokémon.");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

module.exports = db;
