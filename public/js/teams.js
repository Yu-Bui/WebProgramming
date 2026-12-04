// teams.js — Teams page: create, edit, delete teams and share them to the forum
const { el } = PKData;

const listView = document.getElementById("teamListView");
const editorView = document.getElementById("teamEditorView");
const teamList = document.getElementById("teamList");
const listStatus = document.getElementById("teamListStatus");
const listFlash = document.getElementById("listFlash");

const form = document.getElementById("teamForm");
const editorTitle = document.getElementById("editorTitle");
const editorFlash = document.getElementById("editorFlash");
const saveBtn = document.getElementById("saveTeam");
const nameInput = document.getElementById("teamName");
const notesInput = document.getElementById("teamNotes");
const editor = TeamEditor.create(document.getElementById("teamMembers"));

const shareDialog = document.getElementById("shareDialog");
const shareForm = document.getElementById("shareForm");
const shareFlash = document.getElementById("shareFlash");
const shareTitle = document.getElementById("shareTitle");
const shareBody = document.getElementById("shareBody");

let teams = [];
let editingId = null;
let sharingId = null;

function flash(target, text, type = "error") {
  target.textContent = text;
  target.className = `flash ${type}`;
}

function errorText(data) {
  return (data && data.errors ? data.errors : ["Something went wrong."]).join(" ");
}

// ── READ ────────────────────────────────────────────────────────────
async function loadTeams() {
  try {
    const res = await fetch("/api/teams");
    if (res.status === 401) return (location.href = "/login.html?error=login-required");
    teams = await res.json();
    renderList();
  } catch {
    listStatus.textContent = "Couldn't load your teams. Refresh to try again.";
  }
}

function renderList() {
  listStatus.textContent = teams.length ? "" : "No teams yet. Click “New team” to build your first one.";
  teamList.replaceChildren(...teams.map(teamCard));
}

function teamCard(team) {
  const li = el("li", "team-card");

  const head = el("div", "team-card-head");
  const titleBox = el("div");
  titleBox.append(el("h3", "", team.name));
  const record = team.games ? `${team.wins}W – ${team.games - team.wins}L in logged matches` : "Not used in a match yet";
  titleBox.append(el("div", "match-meta", `${team.members.length} Pokémon · ${record}`));

  const actions = el("div", "match-actions");
  const editBtn = el("button", "btn-small", "Edit");
  editBtn.type = "button";
  editBtn.addEventListener("click", () => openEditor(team));
  const shareBtn = el("button", "btn-small", "Share to forum");
  shareBtn.type = "button";
  shareBtn.addEventListener("click", () => openShare(team));
  const logLink = el("a", "btn-small", "Log a match");
  logLink.href = `/matches?team=${team.id}`;
  const deleteBtn = el("button", "btn-small btn-danger", "Delete");
  deleteBtn.type = "button";
  deleteBtn.addEventListener("click", () => deleteTeam(team));
  actions.append(editBtn, shareBtn, logLink, deleteBtn);

  head.append(titleBox, actions);
  li.append(head, PKData.spriteRow(team.members, 56));

  if (team.notes) li.append(el("p", "match-notes", team.notes));

  const details = el("details", "set-details");
  details.append(el("summary", "", "Show builds"));
  const grid = el("div", "set-view-grid");
  details.addEventListener(
    "toggle",
    () => {
      if (!grid.childElementCount) grid.append(...team.members.map(PKData.renderSetCard));
    },
    { once: true }
  );
  details.append(grid);
  li.append(details);
  return li;
}

// ── CREATE / UPDATE ─────────────────────────────────────────────────
function openEditor(team) {
  editingId = team ? team.id : null;
  editorTitle.textContent = team ? `Edit “${team.name}”` : "New team";
  saveBtn.textContent = team ? "Save changes" : "Create team";
  nameInput.value = team ? team.name : "";
  notesInput.value = team ? team.notes : "";
  editor.setSets(team ? team.members : []);
  editorFlash.textContent = "";
  listView.hidden = true;
  editorView.hidden = false;
  window.scrollTo({ top: 0 });
  nameInput.focus();
}

function closeEditor() {
  editingId = null;
  editorView.hidden = true;
  listView.hidden = false;
}

document.getElementById("newTeam").addEventListener("click", () => openEditor(null));
document.getElementById("cancelTeam").addEventListener("click", closeEditor);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  editorFlash.textContent = "";
  const members = editor.getSets();
  if (!members.length) return flash(editorFlash, "Add at least one Pokémon.");

  saveBtn.disabled = true;
  try {
    const res = await fetch(editingId ? `/api/teams/${editingId}` : "/api/teams", {
      method: editingId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: nameInput.value, notes: notesInput.value, members }),
    });
    if (res.status === 401) return (location.href = "/login.html?error=login-required");
    const data = await res.json();
    if (!res.ok) return flash(editorFlash, errorText(data));

    const wasEditing = editingId !== null;
    closeEditor();
    await loadTeams();
    flash(listFlash, wasEditing ? `Saved “${data.name}”.` : `Created “${data.name}”.`, "success");
  } catch {
    flash(editorFlash, "Couldn't reach the server. Try again.");
  } finally {
    saveBtn.disabled = false;
  }
});

// ── DELETE ──────────────────────────────────────────────────────────
async function deleteTeam(team) {
  if (!confirm(`Delete “${team.name}”?\n\nMatches you logged with it keep their Pokémon. Forum posts of it stay up.\nThis can't be undone.`)) return;
  try {
    const res = await fetch(`/api/teams/${team.id}`, { method: "DELETE" });
    if (!res.ok && res.status !== 404) throw new Error();
    teams = teams.filter((t) => t.id !== team.id);
    renderList();
    flash(listFlash, `Deleted “${team.name}”.`, "success");
  } catch {
    flash(listFlash, "Couldn't delete that team. Try again.");
  }
}

// ── SHARE to the forum ──────────────────────────────────────────────
function openShare(team) {
  sharingId = team.id;
  document.getElementById("shareTeamName").textContent = team.name;
  shareTitle.value = team.name;
  shareBody.value = team.notes || "";
  shareFlash.textContent = "";
  shareDialog.showModal();
}

document.getElementById("cancelShare").addEventListener("click", () => shareDialog.close());

shareForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const res = await fetch("/api/forum/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ team_id: sharingId, title: shareTitle.value, body: shareBody.value }),
    });
    const data = await res.json();
    if (!res.ok) return flash(shareFlash, errorText(data));
    location.href = `/post.html?id=${data.id}`;
  } catch {
    flash(shareFlash, "Couldn't reach the server. Try again.");
  }
});

// ── Start ───────────────────────────────────────────────────────────
loadTeams().then(() => {
  // /teams?edit=3 opens that team; /teams?new=1 opens a blank one
  const params = new URLSearchParams(location.search);
  const editId = Number(params.get("edit"));
  const team = teams.find((t) => t.id === editId);
  if (team) openEditor(team);
  else if (params.has("new")) openEditor(null);
});
