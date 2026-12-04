# PKtrack

A battle tracker for Pokémon Champions players. Build teams, log your matches, see your win rate, share teams on a forum, and browse every Pokémon using [PokeAPI](https://pokeapi.co/).

## Run it

You need **Node.js 22.13 or newer** (check with `node --version`). The database is Node's built-in SQLite module, so there's nothing extra to install for it.

```bash
npm install
cp .env.example .env      # then change SESSION_SECRET to any long random string
npm start
```

Open http://localhost:3000.

When it starts, Node prints `ExperimentalWarning: SQLite is an experimental feature`. That's normal. It just means the built-in SQLite module is still marked "experimental" in Node 22.

## Pages

| Page | URL | Who can see it |
|---|---|---|
| Home / About | `/about.html` | Everyone |
| Pokédex (search, type filter, pages) | `/pokedex.html` | Everyone |
| Pokémon details (art, types, stats) | `/pokemon.html?name=pikachu` | Everyone |
| **Forum**: shared teams | `/forum.html` | Everyone (log in to post, like, comment, copy) |
| Forum post | `/post.html?id=1` | Everyone |
| Privacy | `/privacy.html` | Everyone |
| Login | `/login.html` | Everyone |
| Register | `/register.html` | Everyone |
| **Teams**: build and share teams | `/teams` | Logged-in users |
| **Matches**: the match log | `/matches` | Logged-in users |
| **Stats** (win rate, streak, most played, team records, items) | `/stats` | Logged-in users |
| **Profile** (account info, change e-mail, delete account) | `/profile` | Logged-in users |

The logged-in pages are kept in `views/`, not `public/`, so the only way to get them is through `server.js`, which checks for a login first.

## Features

- **Teams:** Build teams of up to 6 Pokémon. Each Pokémon has a held item, ability, nature, up to 4 moves, and **Stat Points**. Stat Points are Pokémon Champions' replacement for EVs: 66 in total, at most 32 per stat. The editor shows each Pokémon's Lv. 50 stats as you type, with ▲/▼ marking the stats its nature raises and lowers.
- **Match log:** Each match records up to 6 Pokémon with the same details. Choose a saved team in "Team used" to fill them in, then change anything you need. A match keeps its own copy of the Pokémon, so editing or deleting a team later doesn't change old matches.
- **Forum:** Share any team as a post with a title and description. Anyone can browse posts.
  - Logged-in users can like a post, comment on it, and use **Copy to my teams**.
  - Authors can edit or delete their posts.
  - Commenters can delete their own comments, and post authors can delete any comment on their posts.
  - A post is a snapshot of the team at the moment it was shared.

## How the requirements are met

- **Database:** SQLite file at `data/pktrack.db`, created on first run (`db.js`). It has these tables: `users`, `teams`, `team_members`, `matches`, `match_pokemon`, `forum_posts`, `forum_comments` and `forum_likes`. Foreign keys with `ON DELETE CASCADE` remove a user's data when they delete their account. If you have a database from the first version, it is upgraded automatically and keeps your old matches.
- **CRUD:**
  - Teams: create, read, update and delete with `/api/teams`.
  - Matches: create, read, update and delete with `/api/matches`.
  - Forum posts and comments: create, read, update and delete with `/api/forum/...`.
  - Every query checks `user_id`, so users can only change their own data.
- **PokeAPI:**
  - The Pokédex, Pokémon pages, autocomplete (Pokémon, items, moves) and the stat calculator load data from PokeAPI in the browser.
  - When saving, the server double-checks with PokeAPI that each Pokémon exists, that its item exists, and that it can have the chosen ability and moves.
- **Shows the user's name:** `public/js/auth.js` asks `/api/me` who is logged in. It then shows "Trainer *name*" in the header and switches the nav links on every page.
- **Stays logged in until the browser closes:** The session cookie has no `maxAge`, which makes it a browser-session cookie. Logout destroys the session right away.
- **Security basics:**
  - Passwords are hashed with scrypt, and the session id is regenerated on login.
  - Cookies are `httpOnly` and `sameSite: lax`.
  - User text is always inserted with `textContent`, never `innerHTML`.

## Files

```
server.js            setup, login/register, page routes, profile API
db.js                database tables (+ upgrade from version 1)
lib/sets.js          checks Pokémon sets with PokeAPI; saves/loads them
routes/teams.js      /api/teams
routes/matches.js    /api/matches and /api/stats
routes/forum.js      /api/forum/...
views/               logged-in-only pages
public/              public pages, css/, js/, pokeball.png
  js/pkdata.js       shared PokeAPI helpers, natures, Lv. 50 stat formula
  js/team-editor.js  the Pokémon set editor used on Teams and Matches
data/                the SQLite database (created automatically, not committed)
```

## Notes

- Some browsers have a "continue where you left off" setting that brings session cookies back after a restart. If that's on, you may still be logged in after reopening the browser. Logging out always works.
- Sessions are kept in memory, so restarting the server logs everyone out. Accounts, teams, matches and posts are saved in the database and stay.
- Lv. 50 stats use the Champions formula: each Stat Point adds 1 to the stat, then the nature multiplies it by 1.1 or 0.9. Treat them as a close estimate, and check the game if a number looks off.
