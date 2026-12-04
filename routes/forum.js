// routes/forum.js — Shared teams that other users can view, like, comment on and copy
const db = require("../db");
const { loadSets, saveSets, transaction } = require("../lib/sets");

function validatePostFields(body) {
  const errors = [];
  const title = String(body.title || "").trim();
  const text = String(body.body || "").trim();
  if (title.length < 3 || title.length > 100) errors.push("Titles must be 3–100 characters.");
  if (text.length > 2000) errors.push("Descriptions must be 2000 characters or fewer.");
  return { errors, title, body: text };
}

module.exports = function forumRoutes(app, { requireLoginApi }) {
  // READ the list of posts (anyone can view the forum)
  app.get("/api/forum/posts", (req, res) => {
    const order = req.query.sort === "top" ? "likes DESC, p.created_at DESC" : "p.created_at DESC, p.id DESC";
    const rows = db
      .prepare(
        `SELECT p.id, p.title, p.team_name, p.team_json, p.created_at, u.username,
                (SELECT COUNT(*) FROM forum_likes l WHERE l.post_id = p.id) AS likes,
                (SELECT COUNT(*) FROM forum_comments c WHERE c.post_id = p.id) AS comments
           FROM forum_posts p
           JOIN users u ON u.id = p.user_id
          ORDER BY ${order}
          LIMIT 100`
      )
      .all();

    // The list only needs each Pokémon's name and id for the sprites
    res.json(
      rows.map(({ team_json, ...post }) => ({
        ...post,
        pokemon: JSON.parse(team_json).map((s) => ({ pokemon: s.pokemon, pokemon_id: s.pokemon_id })),
      }))
    );
  });

  // READ one post with its full team and comments
  app.get("/api/forum/posts/:id", (req, res) => {
    const id = Number(req.params.id);
    const me = req.session.userId || null;
    const post = db
      .prepare(
        `SELECT p.id, p.user_id, p.title, p.body, p.team_name, p.team_json, p.created_at, p.updated_at, u.username,
                (SELECT COUNT(*) FROM forum_likes l WHERE l.post_id = p.id) AS likes
           FROM forum_posts p
           JOIN users u ON u.id = p.user_id
          WHERE p.id = ?`
      )
      .get(id);
    if (!post) return res.status(404).json({ errors: ["Post not found."] });

    const comments = db
      .prepare(
        `SELECT c.id, c.user_id, c.body, c.created_at, u.username
           FROM forum_comments c
           JOIN users u ON u.id = c.user_id
          WHERE c.post_id = ?
          ORDER BY c.created_at, c.id`
      )
      .all(id);

    const likedByMe = me ? !!db.prepare("SELECT 1 FROM forum_likes WHERE post_id = ? AND user_id = ?").get(id, me) : false;

    const { team_json, user_id, ...rest } = post;
    res.json({
      ...rest,
      team: JSON.parse(team_json),
      isMine: user_id === me,
      likedByMe,
      // Comment authors can delete their comments; post authors can delete any comment on their post
      comments: comments.map(({ user_id: commenter, ...c }) => ({
        ...c,
        canDelete: me !== null && (commenter === me || user_id === me),
      })),
    });
  });

  // CREATE a post by sharing one of my teams
  app.post("/api/forum/posts", requireLoginApi, (req, res) => {
    const { errors, title, body } = validatePostFields(req.body);
    const team = db
      .prepare("SELECT id, name FROM teams WHERE id = ? AND user_id = ?")
      .get(Number(req.body.team_id), req.session.userId);
    if (!team) errors.push("Choose one of your teams to share.");
    if (errors.length) return res.status(400).json({ errors });

    const sets = loadSets("team_members", "team_id", [team.id]).get(team.id);
    const info = db
      .prepare("INSERT INTO forum_posts (user_id, title, body, team_name, team_json) VALUES (?, ?, ?, ?, ?)")
      .run(req.session.userId, title, body, team.name, JSON.stringify(sets));
    res.status(201).json({ id: Number(info.lastInsertRowid) });
  });

  // UPDATE my post's title and description
  app.put("/api/forum/posts/:id", requireLoginApi, (req, res) => {
    const { errors, title, body } = validatePostFields(req.body);
    if (errors.length) return res.status(400).json({ errors });
    const info = db
      .prepare("UPDATE forum_posts SET title = ?, body = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?")
      .run(title, body, Number(req.params.id), req.session.userId);
    if (info.changes === 0) return res.status(404).json({ errors: ["Post not found."] });
    res.json({ title, body });
  });

  // DELETE my post (its likes and comments go with it)
  app.delete("/api/forum/posts/:id", requireLoginApi, (req, res) => {
    const info = db
      .prepare("DELETE FROM forum_posts WHERE id = ? AND user_id = ?")
      .run(Number(req.params.id), req.session.userId);
    if (info.changes === 0) return res.status(404).json({ errors: ["Post not found."] });
    res.status(204).end();
  });

  // Like / unlike a post
  app.post("/api/forum/posts/:id/like", requireLoginApi, (req, res) => {
    const id = Number(req.params.id);
    if (!db.prepare("SELECT id FROM forum_posts WHERE id = ?").get(id)) {
      return res.status(404).json({ errors: ["Post not found."] });
    }
    const removed = db.prepare("DELETE FROM forum_likes WHERE post_id = ? AND user_id = ?").run(id, req.session.userId);
    if (removed.changes === 0) {
      db.prepare("INSERT INTO forum_likes (post_id, user_id) VALUES (?, ?)").run(id, req.session.userId);
    }
    const { likes } = db.prepare("SELECT COUNT(*) AS likes FROM forum_likes WHERE post_id = ?").get(id);
    res.json({ liked: removed.changes === 0, likes });
  });

  // Add a comment
  app.post("/api/forum/posts/:id/comments", requireLoginApi, (req, res) => {
    const id = Number(req.params.id);
    const body = String(req.body.body || "").trim();
    if (!db.prepare("SELECT id FROM forum_posts WHERE id = ?").get(id)) {
      return res.status(404).json({ errors: ["Post not found."] });
    }
    if (!body || body.length > 1000) return res.status(400).json({ errors: ["Comments must be 1–1000 characters."] });

    const info = db
      .prepare("INSERT INTO forum_comments (post_id, user_id, body) VALUES (?, ?, ?)")
      .run(id, req.session.userId, body);
    const comment = db
      .prepare(
        `SELECT c.id, c.body, c.created_at, u.username
           FROM forum_comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?`
      )
      .get(info.lastInsertRowid);
    res.status(201).json({ ...comment, canDelete: true });
  });

  // Delete a comment (the comment's author, or the post's author)
  app.delete("/api/forum/comments/:id", requireLoginApi, (req, res) => {
    const info = db
      .prepare(
        `DELETE FROM forum_comments
          WHERE id = ?
            AND (user_id = ? OR post_id IN (SELECT id FROM forum_posts WHERE user_id = ?))`
      )
      .run(Number(req.params.id), req.session.userId, req.session.userId);
    if (info.changes === 0) return res.status(404).json({ errors: ["Comment not found."] });
    res.status(204).end();
  });

  // Copy a shared team into my own teams
  app.post("/api/forum/posts/:id/copy", requireLoginApi, (req, res) => {
    const post = db
      .prepare(
        `SELECT p.team_name, p.team_json, u.username
           FROM forum_posts p JOIN users u ON u.id = p.user_id WHERE p.id = ?`
      )
      .get(Number(req.params.id));
    if (!post) return res.status(404).json({ errors: ["Post not found."] });

    const name = `${post.team_name} (from ${post.username})`.slice(0, 50);
    const id = transaction(() => {
      const info = db.prepare("INSERT INTO teams (user_id, name) VALUES (?, ?)").run(req.session.userId, name);
      saveSets("team_members", "team_id", info.lastInsertRowid, JSON.parse(post.team_json));
      return Number(info.lastInsertRowid);
    });
    res.status(201).json({ id, name });
  });
};
