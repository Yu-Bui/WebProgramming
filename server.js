// server.js — Main server file for PKtrack
require("dotenv").config();

const express = require("express");
const session = require("express-session");
const path = require("path");
const crypto = require("crypto");
const db = require("./db");

const app = express();

// Lets us read form data (login/register) and JSON (the matches API) from req.body
app.use(express.urlencoded({ extended: false }));
app.use(express.json());

// Sessions remember who is logged in.
// No maxAge on the cookie = a "session cookie", so the browser deletes it
// when it is closed. Logging out destroys it right away.
app.use(
  session({
    secret: process.env.SESSION_SECRET || "dev-secret-change-me",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true, // page JavaScript can't read the cookie
      sameSite: "lax", // other sites can't submit forms as the user
    },
  })
);

// ── Helpers ────────────────────────────────────────────────────────

// Hash passwords with scrypt (built into Node) so we never store the real password
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function checkPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  const attempt = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(attempt, Buffer.from(hash, "hex"));
}

// Used on login so the old session id can't be reused (session fixation)
function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => (err ? reject(err) : resolve()));
  });
}

// Lets async route handlers pass errors to Express's error handler
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Pages that need a login: send visitors to the login page
function requireLogin(req, res, next) {
  if (!req.session.userId) {
    return res.redirect("/login.html?error=login-required");
  }
  next();
}

// API routes that need a login: answer with an error instead of a redirect
function requireLoginApi(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ errors: ["You must be logged in."] });
  }
  next();
}

// ── Page routes ────────────────────────────────────────────────────

app.get("/", (req, res) => res.redirect("/about.html"));

// Logged-in-only pages live in /views (not /public), so they can't be opened directly
app.get("/profile", requireLogin, (req, res) => res.sendFile(path.join(__dirname, "views", "profile.html")));
app.get("/matches", requireLogin, (req, res) => res.sendFile(path.join(__dirname, "views", "matches.html")));
app.get("/stats", requireLogin, (req, res) => res.sendFile(path.join(__dirname, "views", "stats.html")));
app.get("/teams", requireLogin, (req, res) => res.sendFile(path.join(__dirname, "views", "teams.html")));

// Serves everything in "public" (HTML, CSS, JS, images)
app.use(express.static(path.join(__dirname, "public")));

// ── Auth routes ────────────────────────────────────────────────────

app.post("/register", (req, res) => {
  const username = String(req.body.username || "").trim();
  const email = String(req.body.email || "").trim();
  const password = String(req.body.password || "");

  // Server-side validation (matches the rules on the register form)
  if (!username || !email || !password) return res.redirect("/register.html?error=missing");
  if (!/^[A-Za-z0-9_.-]{3,50}$/.test(username)) return res.redirect("/register.html?error=username");
  if (email.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.redirect("/register.html?error=email");
  if (password.length < 8 || password.length > 200) return res.redirect("/register.html?error=password");

  const existing = db.prepare("SELECT id FROM users WHERE username = ?").get(username);
  if (existing) return res.redirect("/register.html?error=taken");

  db.prepare("INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)").run(
    username,
    email,
    hashPassword(password)
  );
  res.redirect("/login.html?registered=1");
});

app.post(
  "/login",
  wrap(async (req, res) => {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");
    const user = db.prepare("SELECT * FROM users WHERE username = ?").get(username);

    if (!user || !checkPassword(password, user.password_hash)) {
      return res.redirect("/login.html?error=invalid");
    }

    await regenerateSession(req);
    req.session.userId = user.id;
    req.session.username = user.username;
    res.redirect("/profile");
  })
);

app.get("/logout", (req, res) => {
  req.session.destroy((err) => {
    if (err) console.error(err);
    res.clearCookie("connect.sid");
    res.redirect("/login.html?loggedout=1");
  });
});

// ── API: who is logged in (used by the nav bar on every page) ─────

app.get("/api/me", (req, res) => {
  if (!req.session.userId) return res.json({ loggedIn: false });
  res.json({ loggedIn: true, username: req.session.username });
});

app.get("/api/profile", requireLoginApi, (req, res) => {
  const user = db
    .prepare("SELECT username, email, created_at FROM users WHERE id = ?")
    .get(req.session.userId);
  const counts = db
    .prepare(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(result = 'win'), 0) AS wins
         FROM matches WHERE user_id = ?`
    )
    .get(req.session.userId);
  const teams = db.prepare("SELECT COUNT(*) AS n FROM teams WHERE user_id = ?").get(req.session.userId).n;
  const posts = db.prepare("SELECT COUNT(*) AS n FROM forum_posts WHERE user_id = ?").get(req.session.userId).n;
  res.json({ ...user, totalMatches: counts.total, wins: counts.wins, teams, posts });
});

// Update the user's e-mail
app.put("/api/profile", requireLoginApi, (req, res) => {
  const email = String(req.body.email || "").trim();
  if (email.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ errors: ["Please enter a valid e-mail address."] });
  }
  db.prepare("UPDATE users SET email = ? WHERE id = ?").run(email, req.session.userId);
  res.json({ email });
});

// Delete the account (their teams, matches, posts, comments and likes are removed too,
// thanks to ON DELETE CASCADE)
app.delete("/api/account", requireLoginApi, (req, res) => {
  db.prepare("DELETE FROM users WHERE id = ?").run(req.session.userId);
  req.session.destroy(() => {
    res.clearCookie("connect.sid");
    res.status(204).end();
  });
});

// ── Feature routes (each file adds its own /api/... routes) ───────

const helpers = { requireLoginApi, wrap };
require("./routes/teams")(app, helpers);
require("./routes/matches")(app, helpers);
require("./routes/forum")(app, helpers);

// ── 404 and error handling ─────────────────────────────────────────

app.use((req, res) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ errors: ["Not found."] });
  res.status(404).sendFile(path.join(__dirname, "public", "404.html"));
});

app.use((err, req, res, next) => {
  console.error(err);
  if (req.path.startsWith("/api/")) return res.status(500).json({ errors: ["Something went wrong on the server."] });
  res.status(500).send("Something went wrong on the server.");
});

// Start the server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
