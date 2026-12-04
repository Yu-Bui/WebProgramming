// forum.js — Lists shared teams. Anyone can browse; logging in lets you post and interact.
const { el } = PKData;

const list = document.getElementById("postList");
const statusEl = document.getElementById("forumStatus");
const sortSelect = document.getElementById("sort");
const searchInput = document.getElementById("forumSearch");

let posts = [];

async function loadPosts() {
  statusEl.textContent = "Loading…";
  try {
    const res = await fetch(`/api/forum/posts?sort=${sortSelect.value}`);
    posts = await res.json();
    render();
  } catch {
    statusEl.textContent = "Couldn't load the forum. Refresh to try again.";
  }
}

function render() {
  // Search by title, author, team name or Pokémon
  const q = searchInput.value.trim().toLowerCase();
  const slugQ = PKData.slug(q);
  const shown = q
    ? posts.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.username.toLowerCase().includes(q) ||
          p.team_name.toLowerCase().includes(q) ||
          p.pokemon.some((m) => m.pokemon.includes(slugQ))
      )
    : posts;

  statusEl.textContent = posts.length
    ? shown.length
      ? ""
      : "No posts match your search."
    : "No teams have been shared yet. Be the first!";

  list.replaceChildren(
    ...shown.map((p) => {
      const li = el("li");
      const link = el("a", "post-card");
      link.href = `/post.html?id=${p.id}`;
      const text = el("div", "post-card-text");
      text.append(el("h2", "post-card-title", p.title));
      text.append(el("div", "match-meta", `by ${p.username} · ${PKtrack.formatTimestamp(p.created_at)} · ${p.team_name}`));
      const counts = el("div", "post-counts");
      counts.append(
        el("span", "", `♥ ${p.likes} ${p.likes === 1 ? "like" : "likes"}`),
        el("span", "", `💬 ${p.comments} ${p.comments === 1 ? "comment" : "comments"}`)
      );
      link.append(text, PKData.spriteRow(p.pokemon, 48), counts);
      li.append(link);
      return li;
    })
  );
}

sortSelect.addEventListener("change", loadPosts);
searchInput.addEventListener("input", render);

loadPosts();
