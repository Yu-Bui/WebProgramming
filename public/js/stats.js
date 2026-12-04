// stats.js — Shows the logged-in user's battle statistics from /api/stats
const { el } = PKData;

function tile(label, value, sub) {
  const t = el("div", "tile");
  t.append(el("div", "tile-label", label), el("div", "tile-value", value));
  if (sub) t.append(el("div", "tile-sub", sub));
  return t;
}

// One row with an optional picture, a name, a note and a win-rate bar
function barRow({ imgSrc, name, href, note, percent, title }) {
  const li = el("li", "played-row" + (imgSrc ? "" : " no-img"));
  if (imgSrc) {
    const img = el("img");
    img.src = imgSrc;
    img.alt = "";
    img.onerror = () => (img.style.visibility = "hidden");
    li.append(img);
  }
  const body = el("div");
  const head = el("div", "played-name");
  const label = href ? el("a", "", name) : el("span", "played-label", name);
  if (href) {
    label.href = href;
    label.style.color = "inherit";
  }
  head.append(label, el("span", "", note));
  body.append(head);
  if (percent !== undefined) {
    const track = el("div", "bar-track");
    track.title = title || "";
    const fill = el("div", "bar-fill");
    fill.style.width = `${percent}%`;
    track.append(fill);
    body.append(track);
  }
  li.append(body);
  return li;
}

function emptyNote(text) {
  return el("li", "muted", text);
}

async function loadStats() {
  const status = document.getElementById("statsStatus");
  try {
    const res = await fetch("/api/stats");
    if (res.status === 401) return (location.href = "/login.html?error=login-required");
    const s = await res.json();

    if (s.total === 0) {
      const link = el("a", "", "Log your first match");
      link.href = "/matches";
      status.replaceChildren("No matches logged yet. ", link, " to see your stats.");
      return;
    }
    status.textContent = "";
    document.getElementById("statsBody").hidden = false;

    // Headline numbers
    const word = (n, one, many) => (n === 1 ? one : many);
    const streakText = s.streak.count
      ? `${s.streak.count} ${s.streak.type === "win" ? word(s.streak.count, "win", "wins") : word(s.streak.count, "loss", "losses")}`
      : "—";
    document.getElementById("tiles").replaceChildren(
      tile("Matches played", s.total),
      tile("Win rate", `${s.winRate}%`, `${s.wins}W – ${s.losses}L`),
      tile("Wins", s.wins),
      tile("Losses", s.losses),
      tile("Current streak", streakText)
    );

    // Most played Pokémon with each one's win rate as a bar
    document.getElementById("mostPlayed").replaceChildren(
      ...s.mostPlayed.map((p) => {
        const rate = Math.round((p.wins / p.games) * 100);
        return barRow({
          imgSrc: PKData.spriteUrl(p.pokemon_id),
          name: PKData.pretty(p.pokemon),
          href: `/pokemon.html?name=${encodeURIComponent(p.pokemon)}`,
          note: `${p.games} ${word(p.games, "game", "games")} · ${rate}% wins`,
          percent: rate,
          title: `${p.wins} wins of ${p.games}`,
        });
      })
    );

    // Teams' records
    const teamList = document.getElementById("teamRecords");
    teamList.replaceChildren(
      ...(s.teamRecords.length
        ? s.teamRecords.map((t) => {
            const rate = Math.round((t.wins / t.games) * 100);
            return barRow({
              name: t.name,
              note: `${t.wins}W – ${t.games - t.wins}L · ${rate}%`,
              percent: rate,
              title: `${t.wins} wins of ${t.games}`,
            });
          })
        : [emptyNote("Pick a saved team when you log a match to see team records here.")])
    );

    // Most used held items
    const itemList = document.getElementById("topItems");
    itemList.replaceChildren(
      ...(s.topItems.length
        ? s.topItems.map((i) =>
            barRow({
              imgSrc: PKData.itemSpriteUrl(i.item),
              name: PKData.pretty(i.item),
              note: `${i.uses} ${word(i.uses, "use", "uses")}`,
            })
          )
        : [emptyNote("Add held items to your match Pokémon to see them here.")])
    );

    // Five most recent matches
    document.getElementById("recentMatches").replaceChildren(
      ...s.recent.map((m) => {
        const li = el("li", "match-card");
        const title = el("div", "match-title");
        title.append(el("span", `result-badge ${m.result}`, m.result), el("span", "", m.opponent ? `vs ${m.opponent}` : "Match"));
        const meta = [PKtrack.formatDate(m.played_on)];
        if (m.team_name) meta.push(m.team_name);
        li.append(title, el("div", "match-meta", meta.join(" · ")), PKData.spriteRow(m.pokemon, 36));
        return li;
      })
    );
  } catch {
    status.textContent = "Couldn't load your stats. Refresh to try again.";
  }
}

loadStats();
