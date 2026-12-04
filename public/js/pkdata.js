// pkdata.js — Shared Pokémon helpers used by the Teams, Matches, Stats and Forum pages.
// Loads data from PokeAPI (cached), knows the natures, calculates Lv. 50 stats,
// and draws a read-only card for a Pokémon set.

const PKData = (() => {
  const API = "https://pokeapi.co/api/v2";

  // Pokémon Champions Stat Points: 66 total, max 32 per stat
  const MAX_SP_TOTAL = 66;
  const MAX_SP_STAT = 32;

  const STATS = [
    ["hp", "HP"],
    ["atk", "Atk"],
    ["def", "Def"],
    ["spa", "SpA"],
    ["spd", "SpD"],
    ["spe", "Spe"],
  ];

  // PokeAPI stat names -> our short keys
  const API_STAT = {
    hp: "hp",
    attack: "atk",
    defense: "def",
    "special-attack": "spa",
    "special-defense": "spd",
    speed: "spe",
  };

  // Each nature raises one stat by 10% and lowers another by 10% (or neither)
  const NATURES = {
    hardy: [null, null], lonely: ["atk", "def"], brave: ["atk", "spe"], adamant: ["atk", "spa"], naughty: ["atk", "spd"],
    bold: ["def", "atk"], docile: [null, null], relaxed: ["def", "spe"], impish: ["def", "spa"], lax: ["def", "spd"],
    timid: ["spe", "atk"], hasty: ["spe", "def"], serious: [null, null], jolly: ["spe", "spa"], naive: ["spe", "spd"],
    modest: ["spa", "atk"], mild: ["spa", "def"], quiet: ["spa", "spe"], bashful: [null, null], rash: ["spa", "spd"],
    calm: ["spd", "atk"], gentle: ["spd", "def"], sassy: ["spd", "spe"], careful: ["spd", "spa"], quirky: [null, null],
  };

  const statLabel = Object.fromEntries(STATS);

  // "Mr. Mime" -> "mr-mime" (PokeAPI style)
  function slug(value) {
    return String(value || "")
      .trim()
      .toLowerCase()
      .replace(/[.'’:]/g, "")
      .replace(/\s+/g, "-");
  }

  // "mr-mime" -> "Mr Mime"
  function pretty(name) {
    return String(name || "")
      .replace(/-/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function natureLabel(name) {
    const [up, down] = NATURES[name] || [];
    return up ? `${pretty(name)} (+${statLabel[up]} −${statLabel[down]})` : pretty(name);
  }

  function spriteUrl(id) {
    return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;
  }

  function itemSpriteUrl(item) {
    return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/${item}.png`;
  }

  // ── Loading from PokeAPI (each request only happens once) ─────────
  let pokemonListPromise = null;
  let itemListPromise = null;
  const pokemonCache = new Map();

  // Every Pokémon, including regional forms like "ninetales-alola"
  function pokemonList() {
    if (!pokemonListPromise) {
      pokemonListPromise = fetch(`${API}/pokemon?limit=2000`)
        .then((r) => r.json())
        .then((d) => d.results.map((p) => ({ name: p.name, id: Number(p.url.match(/\/(\d+)\/?$/)[1]) })))
        .catch((err) => {
          pokemonListPromise = null; // try again next time
          throw err;
        });
    }
    return pokemonListPromise;
  }

  // Items a Pokémon can hold
  function itemList() {
    if (!itemListPromise) {
      itemListPromise = fetch(`${API}/item-attribute/holdable`)
        .then((r) => r.json())
        .then((d) => d.items.map((i) => i.name).sort())
        .catch((err) => {
          itemListPromise = null;
          throw err;
        });
    }
    return itemListPromise;
  }

  // One Pokémon's abilities, moves and base stats. Resolves to null if not found.
  function getPokemon(name) {
    const key = slug(name);
    if (!key) return Promise.resolve(null);
    if (!pokemonCache.has(key)) {
      const promise = fetch(`${API}/pokemon/${encodeURIComponent(key)}`)
        .then((r) => {
          if (r.status === 404) return null;
          if (!r.ok) throw new Error("PokeAPI error");
          return r.json();
        })
        .then((p) => {
          if (!p) return null;
          const base = {};
          p.stats.forEach((s) => (base[API_STAT[s.stat.name]] = s.base_stat));
          return {
            name: p.name,
            id: p.id,
            types: p.types.map((t) => t.type.name),
            abilities: p.abilities.map((a) => a.ability.name),
            moves: p.moves.map((m) => m.move.name).sort(),
            base,
          };
        })
        .catch((err) => {
          pokemonCache.delete(key);
          throw err;
        });
      pokemonCache.set(key, promise);
    }
    return pokemonCache.get(key);
  }

  // Lv. 50 stats in Pokémon Champions: each Stat Point adds 1 to the stat,
  // then the nature multiplies it by 1.1 or 0.9.
  function calcStats(base, statPoints = {}, nature = "") {
    const [up, down] = NATURES[nature] || [];
    const result = {};
    for (const [key] of STATS) {
      const sp = Number(statPoints[key]) || 0;
      if (key === "hp") {
        result.hp = base.hp === 1 ? 1 : base.hp + 75 + sp; // Shedinja always has 1 HP
      } else {
        const multiplier = key === up ? 1.1 : key === down ? 0.9 : 1;
        result[key] = Math.floor((base[key] + 20 + sp) * multiplier);
      }
    }
    return result;
  }

  // "32 HP / 2 Def / 32 Spe"
  function spSummary(statPoints = {}) {
    const parts = STATS.filter(([k]) => statPoints[k] > 0).map(([k, label]) => `${statPoints[k]} ${label}`);
    return parts.length ? parts.join(" / ") : "No Stat Points";
  }

  // ── Shared <datalist> elements for autocomplete ───────────────────
  function ensureDatalist(id, loader, toOption) {
    let list = document.getElementById(id);
    if (list) return list;
    list = document.createElement("datalist");
    list.id = id;
    document.body.append(list);
    loader()
      .then((values) => {
        list.replaceChildren(
          ...values.map((v) => {
            const option = document.createElement("option");
            option.value = toOption(v);
            return option;
          })
        );
      })
      .catch(() => {}); // autocomplete is optional; the server still checks names
    return list;
  }

  function pokemonDatalist() {
    return ensureDatalist("pk-all-pokemon", pokemonList, (p) => p.name);
  }

  function itemDatalist() {
    return ensureDatalist("pk-all-items", itemList, (i) => i);
  }

  // ── Read-only card for one set ────────────────────────────────────
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function renderSetCard(set) {
    const card = el("article", "set-view");

    const head = el("div", "set-view-head");
    const img = el("img");
    img.src = spriteUrl(set.pokemon_id);
    img.alt = "";
    const title = el("div");
    const name = el("a", "set-view-name", pretty(set.pokemon));
    name.href = `/pokemon.html?name=${encodeURIComponent(set.pokemon)}`;
    title.append(name);
    if (set.item) {
      const item = el("div", "set-view-item");
      const icon = el("img");
      icon.src = itemSpriteUrl(set.item);
      icon.alt = "";
      icon.onerror = () => icon.remove();
      item.append(icon, ` @ ${pretty(set.item)}`);
      title.append(item);
    }
    head.append(img, title);
    card.append(head);

    const details = el("dl", "set-view-details");
    const add = (label, value) => {
      if (!value) return;
      const row = el("div");
      row.append(el("dt", "", label), el("dd", "", value));
      details.append(row);
    };
    add("Ability", pretty(set.ability));
    add("Nature", set.nature ? natureLabel(set.nature) : "");
    add("Stat Points", spSummary(set.stat_points));
    card.append(details);

    if (set.moves && set.moves.length) {
      const moves = el("ul", "set-view-moves");
      set.moves.forEach((m) => moves.append(el("li", "", pretty(m))));
      card.append(moves);
    }

    // Lv. 50 stats need the base stats, so fill them in once PokeAPI answers
    const stats = el("div", "set-view-stats");
    card.append(stats);
    getPokemon(set.pokemon)
      .then((p) => {
        if (!p) return;
        const values = calcStats(p.base, set.stat_points, set.nature);
        stats.replaceChildren(
          el("span", "muted", "Lv. 50: "),
          STATS.map(([k, label]) => `${values[k]} ${label}`).join(" · ")
        );
      })
      .catch(() => {});

    return card;
  }

  // A row of small sprites, e.g. for list items
  function spriteRow(pokemonList, size = 40) {
    const row = el("div", "sprite-row");
    pokemonList.forEach((p) => {
      const img = el("img");
      img.src = spriteUrl(p.pokemon_id);
      img.alt = pretty(p.pokemon);
      img.title = pretty(p.pokemon);
      img.width = size;
      img.height = size;
      row.append(img);
    });
    return row;
  }

  return {
    MAX_SP_TOTAL, MAX_SP_STAT, STATS, NATURES,
    slug, pretty, natureLabel, spriteUrl, itemSpriteUrl,
    pokemonList, itemList, getPokemon, calcStats, spSummary,
    pokemonDatalist, itemDatalist, renderSetCard, spriteRow, el,
  };
})();
