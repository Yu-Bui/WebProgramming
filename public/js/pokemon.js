// pokemon.js — Shows one Pokémon's details from PokeAPI (pokemon.html?name=pikachu)

const API = "https://pokeapi.co/api/v2";
const container = document.getElementById("pokemonDetail");
const statusText = document.getElementById("detailStatus");

const statNames = {
  hp: "HP",
  attack: "Attack",
  defense: "Defense",
  "special-attack": "Sp. Atk",
  "special-defense": "Sp. Def",
  speed: "Speed",
};

// Tiny helper for building elements without innerHTML
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function fact(label, value, className = "") {
  const wrap = el("div");
  wrap.append(el("dt", "", label), el("dd", className, value));
  return wrap;
}

async function load() {
  const name = new URLSearchParams(location.search).get("name");
  if (!name) {
    statusText.textContent = "No Pokémon chosen. Pick one from the Pokédex.";
    return;
  }

  try {
    const res = await fetch(`${API}/pokemon/${encodeURIComponent(name.toLowerCase())}`);
    if (res.status === 404) {
      statusText.textContent = `No Pokémon called "${name}" was found.`;
      return;
    }
    if (!res.ok) throw new Error("Request failed");
    const p = await res.json();

    // Species data has the description and category ("Mouse Pokémon")
    let species = null;
    try {
      const speciesRes = await fetch(p.species.url);
      if (speciesRes.ok) species = await speciesRes.json();
    } catch {
      /* the page still works without it */
    }

    render(p, species);
  } catch {
    statusText.textContent = "Couldn't reach PokeAPI. Check your connection and refresh.";
  }
}

function render(p, species) {
  const displayName = PKtrack.prettyName(p.name);
  document.title = `${displayName.replace(/\b\w/g, (c) => c.toUpperCase())} | PKtrack`;
  statusText.textContent = "";

  // Left column: artwork, name, types
  const art = el("section", "detail-art");
  const img = el("img");
  img.src = p.sprites.other?.["official-artwork"]?.front_default || p.sprites.front_default || "/pokeball.png";
  img.alt = `${displayName} artwork`;
  const chips = el("div", "chip-row");
  p.types.forEach((t) => chips.append(el("span", `type-chip type-${t.type.name}`, t.type.name)));
  art.append(
    img,
    el("span", "dex-number", `#${String(p.id).padStart(4, "0")}`),
    el("h1", "detail-name", displayName),
    chips
  );

  const genus = species?.genera.find((g) => g.language.name === "en");
  if (genus) art.append(el("span", "muted", genus.genus));

  // Button to log a match with this Pokémon (only shown when logged in)
  const logBtn = el("a", "btn-primary", "Log a match with this Pokémon");
  logBtn.href = `/matches?pokemon=${encodeURIComponent(p.name)}`;
  logBtn.dataset.auth = "in";
  art.append(logBtn);

  const record = el("p", "muted");
  record.dataset.auth = "in";
  art.append(record);

  // Right column: description, facts, base stats
  const info = el("div", "page-content");

  const about = el("section", "panel");
  about.append(el("h2", "", "About"));
  const flavor = species?.flavor_text_entries.find((f) => f.language.name === "en");
  if (flavor) about.append(el("p", "flavor", flavor.flavor_text.replace(/[\f\n\r]+/g, " ")));

  const facts = el("dl", "facts");
  facts.append(
    fact("Height", `${(p.height / 10).toFixed(1)} m`),
    fact("Weight", `${(p.weight / 10).toFixed(1)} kg`),
    fact(
      "Abilities",
      p.abilities.map((a) => PKtrack.prettyName(a.ability.name) + (a.is_hidden ? " (hidden)" : "")).join(", "),
      "capitalize"
    ),
    fact("Base XP", p.base_experience ?? "—")
  );
  about.append(facts);

  const stats = el("section", "panel");
  const total = p.stats.reduce((sum, s) => sum + s.base_stat, 0);
  stats.append(el("h2", "", `Base stats · ${total} total`));
  const bars = el("ul", "bar-list");
  p.stats.forEach((s) => {
    const row = el("li", "bar-row");
    const track = el("div", "bar-track");
    const fill = el("div", "bar-fill");
    fill.style.width = `${Math.min(100, (s.base_stat / 255) * 100)}%`; // 255 is the highest possible
    track.append(fill);
    row.append(el("span", "bar-label", statNames[s.stat.name] || s.stat.name), el("span", "bar-value", s.base_stat), track);
    bars.append(row);
  });
  stats.append(bars);

  // Previous / next links
  const nav = el("nav", "detail-nav");
  if (p.id > 1) {
    const prev = el("a", "btn-secondary", "← Previous");
    prev.href = `/pokemon.html?name=${p.id - 1}`;
    nav.append(prev);
  } else {
    nav.append(el("span"));
  }
  if (p.id < 1025) {
    const next = el("a", "btn-secondary", "Next →");
    next.href = `/pokemon.html?name=${p.id + 1}`;
    nav.append(next);
  }

  info.append(about, stats, nav);
  container.replaceChildren(art, info);

  // If logged in, show the user's own record with this Pokémon
  PKtrack.ready.then(async (user) => {
    if (!user) return;
    try {
      const res = await fetch("/api/matches");
      if (!res.ok) return;
      // Matches where this Pokémon was one of the ones used
      const mine = (await res.json()).filter((m) => m.pokemon.some((set) => set.pokemon === p.name));
      const wins = mine.filter((m) => m.result === "win").length;
      record.textContent = mine.length
        ? `Your record: ${wins}W – ${mine.length - wins}L`
        : "You haven't logged a match with this Pokémon yet.";
    } catch {
      /* not important enough to show an error */
    }
  });
}

load();
