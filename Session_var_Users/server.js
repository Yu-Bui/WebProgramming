// server.js — Main server file for PKtrack
require("dotenv").config();

const express = require("express");
const session = require("express-session");
const path = require("path");

const app = express();

// Allows us to read form data from req.body
app.use(express.urlencoded({ extended: false }));

// Sets up the session so we can remember who is logged in
app.use(
  session({
    secret: process.env.SESSION_SECRET || "dev-secret",
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 24 }, // 1 day
  })
);

// Serves all files in the "public" folder (HTML, CSS, JS, images)
app.use(express.static(path.join(__dirname, "public")));

// Temporary array to store users (resets when server restarts)
const users = [];

// Helper to prevent HTML injection in the username
function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Reusable header for the profile page
function renderHeader() {
  return `
    <header class="main-header">
      <a href="/about.html" class="brand">
        <img src="/pokeball.png" alt="Pokeball" class="brand-icon">
        PKtrack
      </a>
      <nav class="main-nav">
        <ul class="nav-list">
          <li><a href="/about.html">Home</a></li>
          <li><a href="/about.html">About Us</a></li>
          <li><a href="/profile" class="active">Profile</a></li>
          <li><a href="/logout">Logout</a></li>
        </ul>
      </nav>
      <button class="theme-toggle" id="themeToggle" type="button">
        <span class="toggle-label" id="toggleLabel">Light</span>
        <span class="toggle-track"><span class="toggle-knob"></span></span>
      </button>
    </header>
  `;
}

// Reusable footer for the profile page
function renderFooter() {
  return `
    <footer class="main-footer">
      <p class="copyright">&copy; 2026 PKtrack. All rights reserved.</p>
    </footer>
  `;
}

// ── Routes ─────────────────────────────────────────────────────────

// If user goes to localhost:3000, send them to the about page
app.get("/", (req, res) => {
  res.redirect("/about.html");
});

// Handle the register form submission
app.post("/register", (req, res) => {
  const { username, email, password } = req.body;

  // Basic server-side validation
  if (!username || !email || !password) {
    return res.status(400).send("Missing fields.");
  }
  if (password.length < 8) {
    return res.status(400).send("Password too short.");
  }
  if (users.some((u) => u.username === username)) {
    return res.status(409).send("Username taken.");
  }

  // Save the new user
  users.push({ username, email, password });
  res.redirect("/login.html");
});

// Handle the login form submission
app.post("/login", (req, res) => {
  const { username, password } = req.body;
  const user = users.find(
    (u) => u.username === username && u.password === password
  );

  if (!user) {
    return res.status(401).send("Invalid username or password.");
  }

  // Save the username in the session to remember they are logged in
  req.session.username = user.username;
  res.redirect("/profile");
});

// Show the profile page (only if logged in)
app.get("/profile", (req, res) => {
  // If no username in session, they aren't logged in
  if (!req.session.username) {
    return res.redirect("/login.html");
  }

  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Profile | PKtrack</title>
  <link rel="stylesheet" href="/css/pktrack.css">
</head>
<body>
  <div class="page-layout">
    ${renderHeader()}
    <main class="auth-area">
      <section class="auth-card">
        <h1>Welcome, ${escapeHtml(req.session.username)}</h1>
        <p class="subtitle">You are logged in.</p>
        <p class="auth-switch"><a href="/logout">Log out</a></p>
      </section>
    </main>
    ${renderFooter()}
  </div>
  <script src="/js/theme.js"></script>
</body>
</html>`);
});

// Log the user out by destroying the session
app.get("/logout", (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.log(err);
    }
    res.clearCookie("connect.sid"); // Clear the cookie
    res.redirect("/login.html");
  });
});

// Start the server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});