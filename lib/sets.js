// lib/sets.js — Checking and saving Pokémon "sets"
// A set is one Pokémon plus its build: nature, item, ability, moves, Stat Points.
// Teams, matches and forum posts all use sets, so the code lives here once.

const db = require("../db");

// Pokémon Champions uses Stat Points instead of EVs/IVs:
// up to 66 in total, and at most 32 in any one stat.
const STAT_KEYS = ["hp", "atk", "def", "spa", "spd", "spe"];
const MAX_SP_TOTAL = 66;
const MAX_SP_STAT = 32;
const MAX_TEAM_SIZE = 6;

const NATURES = [
  "hardy", "lonely", "brave", "adamant", "naughty",
  "bold", "docile", "relaxed", "impish", "lax",
  "timid", "hasty", "serious", "jolly", "naive",
  "modest", "mild", "quiet", "bashful", "rash",
  "calm", "gentle", "sassy", "careful", "quirky",
];

// "Mr. Mime" -> "mr-mime", "King's Rock" -> "kings-rock" (PokeAPI's naming style)
function slug(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[.'’:]/g, "")
    .replace(/\s+/g, "-");
}

// "mr-mime" -> "Mr Mime"
function pretty(name) {
  return String(name)
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

// ── PokeAPI lookups (cached so each name is only fetched once) ─────

const pokemonCache = new Map();
const itemCache = new Map();

async function fetchJson(url) {
  const response = await fetch(url);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`PokeAPI responded with ${response.status}`);
  return response.json();
}

// Returns { name, id, abilities: [...], moves: Set } or null if it doesn't exist
async function lookupPokemon(rawName) {
  const name = slug(rawName);
  if (!/^[a-z0-9-]{1,50}$/.test(name)) return null;
  if (pokemonCache.has(name)) return pokemonCache.get(name);

  const data = await fetchJson(`https://pokeapi.co/api/v2/pokemon/${name}`);
  const pokemon = data && {
    name: data.name,
    id: data.id,
    abilities: data.abilities.map((a) => a.ability.name),
    moves: new Set(data.moves.map((m) => m.move.name)),
  };
  pokemonCache.set(name, pokemon);
  return pokemon;
}

// Returns { name } or null if PokeAPI has no item by that name
async function lookupItem(rawName) {
  const name = slug(rawName);
  if (!/^[a-z0-9-]{1,50}$/.test(name)) return null;
  if (itemCache.has(name)) return itemCache.get(name);

  const data = await fetchJson(`https://pokeapi.co/api/v2/item/${name}`);
  const item = data && { name: data.name };
  itemCache.set(name, item);
  return item;
}

// ── Validation ─────────────────────────────────────────────────────

// Checks one set. Returns { errors } or { set }. Throws if PokeAPI can't be reached.
async function validateSet(raw, label) {
  raw = raw || {};
  const errors = [];

  const pokemon = await lookupPokemon(raw.pokemon);
  if (!pokemon) {
    const typed = String(raw.pokemon || "").trim();
    return { errors: [typed ? `${label}: "${typed}" wasn't found on PokeAPI.` : `${label}: choose a Pokémon.`] };
  }
  const who = pretty(pokemon.name);

  const nature = slug(raw.nature);
  if (nature && !NATURES.includes(nature)) errors.push(`${label}: "${raw.nature}" isn't a nature.`);

  const ability = slug(raw.ability);
  if (ability && !pokemon.abilities.includes(ability)) {
    errors.push(`${label}: ${who} can't have the ability "${raw.ability}".`);
  }

  let item = slug(raw.item);
  if (item) {
    const found = await lookupItem(item);
    if (found) item = found.name;
    else errors.push(`${label}: the item "${raw.item}" wasn't found on PokeAPI.`);
  }

  const moves = (Array.isArray(raw.moves) ? raw.moves : []).map(slug).filter(Boolean);
  if (moves.length > 4) errors.push(`${label}: a Pokémon can only know 4 moves.`);
  if (new Set(moves).size !== moves.length) errors.push(`${label}: the same move is listed twice.`);
  const unknownMoves = moves.filter((m) => !pokemon.moves.has(m));
  if (unknownMoves.length) {
    errors.push(`${label}: ${who} can't learn ${unknownMoves.map(pretty).join(", ")}.`);
  }

  const rawSp = raw.stat_points || {};
  const statPoints = {};
  let total = 0;
  for (const key of STAT_KEYS) {
    const value = rawSp[key] === undefined || rawSp[key] === "" ? 0 : Number(rawSp[key]);
    if (!Number.isInteger(value) || value < 0 || value > MAX_SP_STAT) {
      errors.push(`${label}: Stat Points must be whole numbers from 0 to ${MAX_SP_STAT}.`);
      break;
    }
    statPoints[key] = value;
    total += value;
  }
  if (total > MAX_SP_TOTAL) errors.push(`${label}: uses ${total} Stat Points (the max is ${MAX_SP_TOTAL}).`);

  if (errors.length) return { errors };
  return {
    set: { pokemon: pokemon.name, pokemon_id: pokemon.id, nature, item, ability, moves, stat_points: statPoints },
  };
}

// Checks a list of 1-6 sets. Returns { sets } or { errors, status }.
async function validateSets(list) {
  if (!Array.isArray(list) || list.length === 0) {
    return { errors: ["Add at least one Pokémon."], status: 400 };
  }
  if (list.length > MAX_TEAM_SIZE) {
    return { errors: [`A team can have at most ${MAX_TEAM_SIZE} Pokémon.`], status: 400 };
  }

  try {
    const results = await Promise.all(list.map((raw, i) => validateSet(raw, `Pokémon ${i + 1}`)));
    const errors = results.flatMap((r) => r.errors || []);
    if (errors.length) return { errors, status: 400 };
    return { sets: results.map((r) => r.set) };
  } catch (err) {
    console.error(err);
    return { errors: ["Couldn't reach PokeAPI to check the Pokémon. Try again in a moment."], status: 502 };
  }
}

// ── Saving and loading ─────────────────────────────────────────────
// table is "team_members" or "match_pokemon"; ownerColumn is "team_id" or "match_id".

function saveSets(table, ownerColumn, ownerId, sets) {
  db.prepare(`DELETE FROM ${table} WHERE ${ownerColumn} = ?`).run(ownerId);
  const insert = db.prepare(
    `INSERT INTO ${table} (${ownerColumn}, slot, pokemon, pokemon_id, nature, item, ability, moves, stat_points)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  sets.forEach((s, slot) => {
    insert.run(ownerId, slot, s.pokemon, s.pokemon_id, s.nature, s.item, s.ability, JSON.stringify(s.moves), JSON.stringify(s.stat_points));
  });
}

function rowToSet(row) {
  return {
    pokemon: row.pokemon,
    pokemon_id: row.pokemon_id,
    nature: row.nature,
    item: row.item,
    ability: row.ability,
    moves: JSON.parse(row.moves),
    stat_points: JSON.parse(row.stat_points),
  };
}

// Returns a Map of ownerId -> [sets] for many owners in one query
function loadSets(table, ownerColumn, ownerIds) {
  const result = new Map(ownerIds.map((id) => [id, []]));
  if (!ownerIds.length) return result;
  const placeholders = ownerIds.map(() => "?").join(", ");
  const rows = db
    .prepare(`SELECT * FROM ${table} WHERE ${ownerColumn} IN (${placeholders}) ORDER BY ${ownerColumn}, slot`)
    .all(...ownerIds);
  rows.forEach((row) => result.get(row[ownerColumn]).push(rowToSet(row)));
  return result;
}

// Runs fn inside a database transaction, so either everything saves or nothing does
function transaction(fn) {
  db.exec("BEGIN");
  try {
    const value = fn();
    db.exec("COMMIT");
    return value;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

module.exports = { validateSets, saveSets, loadSets, transaction, MAX_TEAM_SIZE };
