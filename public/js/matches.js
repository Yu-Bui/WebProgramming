// matches.js — The match log: create, read, update and delete matches.
// Each match has up to 6 Pokémon with their item, ability, nature, moves and Stat Points.
const { el } = PKData;

const form = document.getElementById("matchForm");
const formTitle = document.getElementById("formTitle");
const formFlash = document.getElementById("formFlash");
const saveBtn = document.getElementById("saveBtn");
const cancelBtn = document.getElementById("cancelEdit");
const teamSelect = document.getElementById("teamSelect");
const list = document.getElementById("matchList");
const listStatus = document.getElementById("listStatus");
const filterSelect = document.getElementById("filter");
const summary = document.getElementById("matchSummary");
const editor = TeamEditor.create(document.getElementById("matchPokemon"));

let matches = [];
let teams = [];
let editingId = null; // null = adding a new match

function todayString() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function showFormMessage(text, type = "error") {
  formFlash.textContent = text;
  formFlash.className = `flash ${type}`;
}

// ── Saved teams for the "Team used" dropdown ────────────────────────
async function loadTeams() {
  try {
    const res = await fetch("/api/teams");
    if (!res.ok) return;
    teams = await res.json();
    teamSelect.replaceChildren(
      new Option("— No saved team —", ""),
      ...teams.map((t) => new Option(`${t.name} (${t.members.length} Pokémon)`, t.id))
    );
  } catch {
    /* the dropdown just stays empty */
  }
}

// Picking a team copies its Pokémon into the form (you can still change them)
teamSelect.addEventListener("change", () => {
  const team = teams.find((t) => t.id === Number(teamSelect.value));
  if (!team) return;
  const hasPokemon = editor.getSets().length > 0;
  if (hasPokemon && !confirm(`Replace the Pokémon in this form with “${team.name}”?`)) return;
  editor.setSets(team.members);
});

// ── READ ────────────────────────────────────────────────────────────
async function loadMatches() {
  try {
    const res = await fetch("/api/matches");
    if (res.status === 401) return (location.href = "/login.html?error=login-required");
    matches = await res.json();
    renderList();
  } catch {
    listStatus.textContent = "Couldn't load your matches. Refresh to try again.";
  }
}

function renderList() {
  const filter = filterSelect.value;
  const shown = filter ? matches.filter((m) => m.result === filter) : matches;
  const wins = matches.filter((m) => m.result === "win").length;

  summary.textContent = matches.length ? `${matches.length} matches · ${wins}W – ${matches.length - wins}L` : "";
  list.replaceChildren(...shown.map(matchItem));

  if (!matches.length) listStatus.textContent = "No matches yet. Log your first one with the form.";
  else if (!shown.length) listStatus.textContent = "No matches with that result.";
  else listStatus.textContent = "";
}

function matchItem(m) {
  const li = el("li", "match-card" + (m.id === editingId ? " editing" : ""));

  const top = el("div", "match-card-top");
  const info = el("div");
  const title = el("div", "match-title");
  title.append(el("span", `result-badge ${m.result}`, m.result));
  title.append(el("span", "", m.opponent ? `vs ${m.opponent}` : "Match"));
  const metaParts = [PKtrack.formatDate(m.played_on)];
  if (m.team_name) metaParts.push(`Team: ${m.team_name}`);
  info.append(title, el("div", "match-meta", metaParts.join(" · ")));

  const actions = el("div", "match-actions");
  const editBtn = el("button", "btn-small", "Edit");
  editBtn.type = "button";
  editBtn.addEventListener("click", () => startEdit(m));
  const deleteBtn = el("button", "btn-small btn-danger", "Delete");
  deleteBtn.type = "button";
  deleteBtn.addEventListener("click", () => deleteMatch(m));
  actions.append(editBtn, deleteBtn);

  top.append(info, actions);
  li.append(top, PKData.spriteRow(m.pokemon, 48));
  if (m.notes) li.append(el("p", "match-notes", m.notes));

  // Full builds are tucked inside a <details> so the list stays short
  const details = el("details", "set-details");
  details.append(el("summary", "", `Show builds (${m.pokemon.length})`));
  const grid = el("div", "set-view-grid");
  details.addEventListener(
    "toggle",
    () => {
      if (!grid.childElementCount) grid.append(...m.pokemon.map(PKData.renderSetCard));
    },
    { once: true }
  );
  details.append(grid);
  li.append(details);
  return li;
}

filterSelect.addEventListener("change", renderList);

// ── UPDATE (fill the form with an existing match) ───────────────────
function startEdit(m) {
  editingId = m.id;
  formTitle.textContent = "Edit match";
  saveBtn.textContent = "Save changes";
  cancelBtn.hidden = false;
  teamSelect.value = m.team_id && teams.some((t) => t.id === m.team_id) ? m.team_id : "";
  form.result.value = m.result;
  form.opponent.value = m.opponent;
  form.played_on.value = m.played_on;
  form.notes.value = m.notes;
  editor.setSets(m.pokemon);
  formFlash.textContent = "";
  renderList();
  form.scrollIntoView({ behavior: "smooth", block: "start" });
}

function resetForm() {
  editingId = null;
  form.reset();
  form.played_on.value = todayString();
  teamSelect.value = "";
  editor.setSets([]);
  formTitle.textContent = "Log a match";
  saveBtn.textContent = "Add match";
  cancelBtn.hidden = true;
  renderList();
}

cancelBtn.addEventListener("click", () => {
  resetForm();
  formFlash.textContent = "";
});

// ── CREATE or UPDATE (form submit) ──────────────────────────────────
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  formFlash.textContent = "";

  const pokemon = editor.getSets();
  if (!pokemon.length) return showFormMessage("Add at least one Pokémon you used.");

  const payload = {
    team_id: teamSelect.value || null,
    result: form.result.value,
    opponent: form.opponent.value,
    played_on: form.played_on.value,
    notes: form.notes.value,
    pokemon,
  };

  saveBtn.disabled = true;
  try {
    const res = await fetch(editingId ? `/api/matches/${editingId}` : "/api/matches", {
      method: editingId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.status === 401) return (location.href = "/login.html?error=login-required");
    const data = await res.json();
    if (!res.ok) return showFormMessage((data.errors || ["Something went wrong."]).join(" "));

    const wasEditing = editingId !== null;
    if (wasEditing) {
      matches = matches.map((m) => (m.id === data.id ? data : m));
    } else {
      matches.unshift(data);
    }
    matches.sort((a, b) => b.played_on.localeCompare(a.played_on) || b.id - a.id);
    resetForm();
    showFormMessage(wasEditing ? "Match updated." : "Match added!", "success");
  } catch {
    showFormMessage("Couldn't reach the server. Try again.");
  } finally {
    saveBtn.disabled = false;
  }
});

// ── DELETE ──────────────────────────────────────────────────────────
async function deleteMatch(m) {
  const names = m.pokemon.map((p) => PKData.pretty(p.pokemon)).join(", ");
  const label = `${m.result.toUpperCase()} on ${PKtrack.formatDate(m.played_on)}${m.opponent ? ` vs ${m.opponent}` : ""}\n${names}`;
  if (!confirm(`Delete this match?\n\n${label}\n\nThis can't be undone.`)) return;

  try {
    const res = await fetch(`/api/matches/${m.id}`, { method: "DELETE" });
    if (res.status === 401) return (location.href = "/login.html?error=login-required");
    if (!res.ok && res.status !== 404) throw new Error();
    matches = matches.filter((x) => x.id !== m.id);
    if (editingId === m.id) resetForm();
    renderList();
    showFormMessage("Match deleted.", "success");
  } catch {
    showFormMessage("Couldn't delete that match. Try again.");
  }
}

// ── Start ───────────────────────────────────────────────────────────
form.played_on.value = todayString();
editor.setSets([]);

Promise.all([loadTeams(), loadMatches()]).then(() => {
  const params = new URLSearchParams(location.search);
  // From a team card: /matches?team=3
  const team = teams.find((t) => t.id === Number(params.get("team")));
  if (team) {
    teamSelect.value = team.id;
    editor.setSets(team.members);
  }
  // From a Pokémon's page: /matches?pokemon=pikachu
  else if (params.get("pokemon")) {
    editor.setSets([{ pokemon: params.get("pokemon") }]);
  }
});
