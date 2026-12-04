// routes/teams.js — Create, read, update and delete a user's teams
const db = require("../db");
const { validateSets, saveSets, loadSets, transaction } = require("../lib/sets");

// Checks the team name and notes. Returns an array of error messages.
function validateTeamFields(body) {
  const errors = [];
  const name = String(body.name || "").trim();
  const notes = String(body.notes || "").trim();
  if (!name) errors.push("Give your team a name.");
  if (name.length > 50) errors.push("Team names must be 50 characters or fewer.");
  if (notes.length > 500) errors.push("Team notes must be 500 characters or fewer.");
  return { errors, name, notes };
}

// Adds each team's Pokémon to the team rows
function withMembers(teams) {
  const members = loadSets("team_members", "team_id", teams.map((t) => t.id));
  return teams.map((t) => ({ ...t, members: members.get(t.id) }));
}

module.exports = function teamRoutes(app, { requireLoginApi, wrap }) {
  // READ all of my teams
  app.get("/api/teams", requireLoginApi, (req, res) => {
    const teams = db
      .prepare(
        `SELECT t.id, t.name, t.notes, t.created_at, t.updated_at,
                COUNT(m.id) AS games,
                COALESCE(SUM(m.result = 'win'), 0) AS wins
           FROM teams t
           LEFT JOIN matches m ON m.team_id = t.id
          WHERE t.user_id = ?
          GROUP BY t.id
          ORDER BY t.updated_at DESC, t.id DESC`
      )
      .all(req.session.userId);
    res.json(withMembers(teams));
  });

  // READ one team
  app.get("/api/teams/:id", requireLoginApi, (req, res) => {
    const team = db
      .prepare("SELECT id, name, notes, created_at, updated_at FROM teams WHERE id = ? AND user_id = ?")
      .get(Number(req.params.id), req.session.userId);
    if (!team) return res.status(404).json({ errors: ["Team not found."] });
    res.json(withMembers([team])[0]);
  });

  // CREATE a team
  app.post(
    "/api/teams",
    requireLoginApi,
    wrap(async (req, res) => {
      const fields = validateTeamFields(req.body);
      const checked = await validateSets(req.body.members);
      const errors = [...fields.errors, ...(checked.errors || [])];
      if (errors.length) return res.status(checked.status || 400).json({ errors });

      const id = transaction(() => {
        const info = db
          .prepare("INSERT INTO teams (user_id, name, notes) VALUES (?, ?, ?)")
          .run(req.session.userId, fields.name, fields.notes);
        saveSets("team_members", "team_id", info.lastInsertRowid, checked.sets);
        return Number(info.lastInsertRowid);
      });

      const team = db.prepare("SELECT id, name, notes, created_at, updated_at FROM teams WHERE id = ?").get(id);
      res.status(201).json(withMembers([team])[0]);
    })
  );

  // UPDATE a team
  app.put(
    "/api/teams/:id",
    requireLoginApi,
    wrap(async (req, res) => {
      const id = Number(req.params.id);
      const existing = db.prepare("SELECT id FROM teams WHERE id = ? AND user_id = ?").get(id, req.session.userId);
      if (!existing) return res.status(404).json({ errors: ["Team not found."] });

      const fields = validateTeamFields(req.body);
      const checked = await validateSets(req.body.members);
      const errors = [...fields.errors, ...(checked.errors || [])];
      if (errors.length) return res.status(checked.status || 400).json({ errors });

      transaction(() => {
        db.prepare("UPDATE teams SET name = ?, notes = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?").run(
          fields.name,
          fields.notes,
          id,
          req.session.userId
        );
        saveSets("team_members", "team_id", id, checked.sets);
      });

      const team = db.prepare("SELECT id, name, notes, created_at, updated_at FROM teams WHERE id = ?").get(id);
      res.json(withMembers([team])[0]);
    })
  );

  // DELETE a team (matches that used it keep their own copy of the Pokémon)
  app.delete("/api/teams/:id", requireLoginApi, (req, res) => {
    const info = db.prepare("DELETE FROM teams WHERE id = ? AND user_id = ?").run(Number(req.params.id), req.session.userId);
    if (info.changes === 0) return res.status(404).json({ errors: ["Team not found."] });
    res.status(204).end();
  });
};
