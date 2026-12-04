// routes/matches.js — Match log (CRUD) and the stats built from it
const db = require("../db");
const { validateSets, saveSets, loadSets, transaction } = require("../lib/sets");

// Checks everything about a match except the Pokémon. Returns { errors, match }.
function validateMatchFields(body, userId) {
  const errors = [];
  const result = body.result;
  const opponent = String(body.opponent || "").trim();
  const notes = String(body.notes || "").trim();
  const playedOn = String(body.played_on || "").trim();

  if (result !== "win" && result !== "loss") errors.push("Result must be win or loss.");
  if (opponent.length > 50) errors.push("Opponent name must be 50 characters or fewer.");
  if (notes.length > 500) errors.push("Notes must be 500 characters or fewer.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(playedOn) || isNaN(Date.parse(playedOn))) {
    errors.push("Please choose a valid date.");
  }

  // The team is optional, but if one is chosen it must belong to this user
  let teamId = null;
  if (body.team_id !== undefined && body.team_id !== null && body.team_id !== "") {
    teamId = Number(body.team_id);
    const team = db.prepare("SELECT id FROM teams WHERE id = ? AND user_id = ?").get(teamId, userId);
    if (!team) errors.push("That team wasn't found.");
  }

  return { errors, match: { result, opponent, notes, played_on: playedOn, team_id: teamId } };
}

const MATCH_SELECT = `
  SELECT m.id, m.result, m.opponent, m.notes, m.played_on, m.team_id, m.created_at,
         t.name AS team_name
    FROM matches m
    LEFT JOIN teams t ON t.id = m.team_id`;

// Adds each match's Pokémon to the match rows
function withPokemon(matches) {
  const sets = loadSets("match_pokemon", "match_id", matches.map((m) => m.id));
  return matches.map((m) => ({ ...m, pokemon: sets.get(m.id) }));
}

function getMatch(id) {
  return withPokemon([db.prepare(`${MATCH_SELECT} WHERE m.id = ?`).get(id)])[0];
}

module.exports = function matchRoutes(app, { requireLoginApi, wrap }) {
  // READ all of my matches
  app.get("/api/matches", requireLoginApi, (req, res) => {
    const rows = db
      .prepare(`${MATCH_SELECT} WHERE m.user_id = ? ORDER BY m.played_on DESC, m.id DESC`)
      .all(req.session.userId);
    res.json(withPokemon(rows));
  });

  // CREATE a match
  app.post(
    "/api/matches",
    requireLoginApi,
    wrap(async (req, res) => {
      const { errors: fieldErrors, match } = validateMatchFields(req.body, req.session.userId);
      const checked = await validateSets(req.body.pokemon);
      const errors = [...fieldErrors, ...(checked.errors || [])];
      if (errors.length) return res.status(checked.status || 400).json({ errors });

      const id = transaction(() => {
        const info = db
          .prepare("INSERT INTO matches (user_id, team_id, result, opponent, notes, played_on) VALUES (?, ?, ?, ?, ?, ?)")
          .run(req.session.userId, match.team_id, match.result, match.opponent, match.notes, match.played_on);
        saveSets("match_pokemon", "match_id", info.lastInsertRowid, checked.sets);
        return Number(info.lastInsertRowid);
      });

      res.status(201).json(getMatch(id));
    })
  );

  // UPDATE a match
  app.put(
    "/api/matches/:id",
    requireLoginApi,
    wrap(async (req, res) => {
      const id = Number(req.params.id);
      const existing = db.prepare("SELECT id FROM matches WHERE id = ? AND user_id = ?").get(id, req.session.userId);
      if (!existing) return res.status(404).json({ errors: ["Match not found."] });

      const { errors: fieldErrors, match } = validateMatchFields(req.body, req.session.userId);
      const checked = await validateSets(req.body.pokemon);
      const errors = [...fieldErrors, ...(checked.errors || [])];
      if (errors.length) return res.status(checked.status || 400).json({ errors });

      transaction(() => {
        db.prepare(
          `UPDATE matches SET team_id = ?, result = ?, opponent = ?, notes = ?, played_on = ?
            WHERE id = ? AND user_id = ?`
        ).run(match.team_id, match.result, match.opponent, match.notes, match.played_on, id, req.session.userId);
        saveSets("match_pokemon", "match_id", id, checked.sets);
      });

      res.json(getMatch(id));
    })
  );

  // DELETE a match (its Pokémon rows are removed by ON DELETE CASCADE)
  app.delete("/api/matches/:id", requireLoginApi, (req, res) => {
    const info = db
      .prepare("DELETE FROM matches WHERE id = ? AND user_id = ?")
      .run(Number(req.params.id), req.session.userId);
    if (info.changes === 0) return res.status(404).json({ errors: ["Match not found."] });
    res.status(204).end();
  });

  // ── Stats ────────────────────────────────────────────────────────
  app.get("/api/stats", requireLoginApi, (req, res) => {
    const userId = req.session.userId;

    const totals = db
      .prepare(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(result = 'win'), 0)  AS wins,
                COALESCE(SUM(result = 'loss'), 0) AS losses
           FROM matches WHERE user_id = ?`
      )
      .get(userId);

    // Each Pokémon counts once per match it appeared in
    const mostPlayed = db
      .prepare(
        `SELECT mp.pokemon, mp.pokemon_id,
                COUNT(DISTINCT m.id) AS games,
                COUNT(DISTINCT CASE WHEN m.result = 'win' THEN m.id END) AS wins
           FROM match_pokemon mp
           JOIN matches m ON m.id = mp.match_id
          WHERE m.user_id = ?
          GROUP BY mp.pokemon, mp.pokemon_id
          ORDER BY games DESC, wins DESC, mp.pokemon
          LIMIT 6`
      )
      .all(userId);

    const topItems = db
      .prepare(
        `SELECT mp.item, COUNT(*) AS uses
           FROM match_pokemon mp
           JOIN matches m ON m.id = mp.match_id
          WHERE m.user_id = ? AND mp.item <> ''
          GROUP BY mp.item
          ORDER BY uses DESC, mp.item
          LIMIT 5`
      )
      .all(userId);

    const teamRecords = db
      .prepare(
        `SELECT t.id, t.name,
                COUNT(m.id) AS games,
                SUM(m.result = 'win') AS wins
           FROM matches m
           JOIN teams t ON t.id = m.team_id
          WHERE m.user_id = ?
          GROUP BY t.id
          ORDER BY games DESC, wins DESC
          LIMIT 5`
      )
      .all(userId);

    const recent = withPokemon(
      db.prepare(`${MATCH_SELECT} WHERE m.user_id = ? ORDER BY m.played_on DESC, m.id DESC LIMIT 5`).all(userId)
    );

    // Current streak: count matching results from the most recent match backwards
    const results = db
      .prepare("SELECT result FROM matches WHERE user_id = ? ORDER BY played_on DESC, id DESC")
      .all(userId)
      .map((r) => r.result);
    let streak = 0;
    while (streak < results.length && results[streak] === results[0]) streak++;

    res.json({
      ...totals,
      winRate: totals.total ? Math.round((totals.wins / totals.total) * 100) : 0,
      streak: { type: results[0] || null, count: streak },
      mostPlayed,
      topItems,
      teamRecords,
      recent,
    });
  });
};
