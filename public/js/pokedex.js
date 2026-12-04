// pokedex.js — Lists every Pokémon from PokeAPI with search, type filter and pages

const API = "https://pokeapi.co/api/v2";
const PAGE_SIZE = 30;

const grid = document.getElementById("dexGrid");
const statusText = document.getElementById("dexStatus");
const searchInput = document.getElementById("dexSearch");
const typeSelect = document.getElementById("dexType");
const prevBtn = document.getElementById("prevPage");
const nextBtn = document.getElementById("nextPage");
const pageInfo = document.getElementById("pageInfo");

let allPokemon = []; // [{ name, id }]
const typeCache = new Map(); // type name -> Set of Pokémon names
let page = 1;

// Pull the id number out of a PokeAPI url like ".../pokemon/25/"
function idFromUrl(url) {
  return Number(url.match(/\/(\d+)\/?$/)[1]);
}

// Keep search, type and page in the URL so the Back button returns here
function saveState() {
  const params = new URLSearchParams();
  if (searchInput.value.trim()) params.set("q", searchInput.value.trim());
  if (typeSelect.value) params.set("type", typeSelect.value);
  if (page > 1) params.set("page", page);
  const query = params.toString();
  history.replaceState(null, "", query ? `?${query}` : location.pathname);
}

async function getTypeNames(type) {
  if (!typeCache.has(type)) {
    const res = await fetch(`${API}/type/${type}`);
    if (!res.ok) throw new Error("Type request failed");
    const data = await res.json();
    typeCache.set(type, new Set(data.pokemon.map((p) => p.pokemon.name)));
  }
  return typeCache.get(type);
}

async function render() {
  const query = searchInput.value.trim().toLowerCase();
  let list = allPokemon;

  if (typeSelect.value) {
    try {
      const names = await getTypeNames(typeSelect.value);
      list = list.filter((p) => names.has(p.name));
    } catch {
      statusText.textContent = "Couldn't load that type from PokeAPI.";
      return;
    }
  }

  if (query) {
    // Search by name ("char") or by number ("25" or "#025")
    const asNumber = Number(query.replace("#", ""));
    list = list.filter((p) => p.name.includes(query.replace(/\s+/g, "-")) || p.id === asNumber);
  }

  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  page = Math.min(Math.max(1, page), totalPages);
  const pageItems = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  grid.replaceChildren(
    ...pageItems.map((p) => {
      const li = document.createElement("li");
      const link = document.createElement("a");
      link.className = "dex-card";
      link.href = `/pokemon.html?name=${encodeURIComponent(p.name)}`;

      const img = document.createElement("img");
      img.src = PKtrack.spriteUrl(p.id);
      img.alt = "";
      img.loading = "lazy";

      const number = document.createElement("span");
      number.className = "dex-number";
      number.textContent = `#${String(p.id).padStart(4, "0")}`;

      const name = document.createElement("span");
      name.className = "dex-name";
      name.textContent = PKtrack.prettyName(p.name);

      link.append(img, number, name);
      li.append(link);
      return li;
    })
  );

  statusText.textContent = list.length ? "" : "No Pokémon match your search.";
  pageInfo.textContent = `Page ${page} of ${totalPages} · ${list.length} Pokémon`;
  prevBtn.disabled = page <= 1;
  nextBtn.disabled = page >= totalPages;
  saveState();
}

async function init() {
  const params = new URLSearchParams(location.search);
  searchInput.value = params.get("q") || "";
  typeSelect.value = params.get("type") || "";
  page = Number(params.get("page")) || 1;

  try {
    // 1025 = every Pokémon in the National Dex (no alternate forms)
    const res = await fetch(`${API}/pokemon?limit=1025`);
    if (!res.ok) throw new Error("List request failed");
    const data = await res.json();
    allPokemon = data.results.map((p) => ({ name: p.name, id: idFromUrl(p.url) }));
    render();
  } catch {
    statusText.textContent = "Couldn't reach PokeAPI. Check your connection and refresh.";
  }
}

let searchTimer;
searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    page = 1;
    render();
  }, 200);
});

typeSelect.addEventListener("change", () => {
  page = 1;
  statusText.textContent = "Loading…";
  render();
});

prevBtn.addEventListener("click", () => {
  page--;
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

nextBtn.addEventListener("click", () => {
  page++;
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

init();
