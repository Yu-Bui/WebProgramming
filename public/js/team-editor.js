// team-editor.js — An editable list of up to 6 Pokémon sets.
// Used on the Teams page and the Matches page:
//   const editor = TeamEditor.create(containerElement);
//   editor.setSets([...]);   // fill it in
//   editor.getSets();        // read what the user entered

const TeamEditor = (() => {
  const { el, STATS, NATURES, MAX_SP_TOTAL, MAX_SP_STAT } = PKData;
  let uid = 0;

  // A <label> + control pair
  function field(labelText, control, className = "form-field") {
    const wrap = el("div", className);
    const label = el("label", "", labelText);
    control.id = `set-field-${++uid}`;
    label.htmlFor = control.id;
    wrap.append(label, control);
    return wrap;
  }

  function textInput(attrs) {
    const input = el("input");
    input.type = "text";
    input.autocomplete = "off";
    Object.assign(input, attrs);
    return input;
  }

  function createCard(set, onRemove) {
    const cardId = ++uid;
    let base = null; // base stats once PokeAPI answers
    let loadToken = 0;
    let pendingAbility = set ? set.ability : "";

    const card = el("fieldset", "set-editor");
    const legend = el("legend", "set-editor-legend");

    // ── Pokémon name, sprite, remove button
    const sprite = el("img", "pokemon-preview");
    sprite.src = "/pokeball.png";
    sprite.alt = "";
    const nameInput = textInput({ placeholder: "e.g. garchomp", maxLength: 50 });
    nameInput.setAttribute("list", "pk-all-pokemon");
    const status = el("span", "set-editor-status");
    const nameField = field("Pokémon", nameInput);
    nameField.append(status);
    const removeBtn = el("button", "btn-small btn-danger", "Remove");
    removeBtn.type = "button";
    removeBtn.addEventListener("click", onRemove);
    const head = el("div", "set-editor-head");
    head.append(sprite, nameField, removeBtn);

    // ── Item, ability, nature
    const itemInput = textInput({ placeholder: "e.g. focus-sash", maxLength: 50 });
    itemInput.setAttribute("list", "pk-all-items");

    const abilitySelect = el("select");
    abilitySelect.append(new Option("— Choose a Pokémon first —", ""));

    const natureSelect = el("select");
    natureSelect.append(new Option("— None —", ""));
    Object.keys(NATURES).forEach((n) => natureSelect.append(new Option(PKData.natureLabel(n), n)));

    const details = el("div", "set-editor-grid");
    details.append(field("Held item", itemInput), field("Ability", abilitySelect), field("Nature", natureSelect));

    // ── 4 moves, with autocomplete from this Pokémon's move list
    const movesList = el("datalist");
    movesList.id = `moves-${cardId}`;
    const moveInputs = [0, 1, 2, 3].map((i) => {
      const input = textInput({ placeholder: `Move ${i + 1}`, maxLength: 50 });
      input.setAttribute("list", movesList.id);
      input.setAttribute("aria-label", `Move ${i + 1}`);
      return input;
    });
    const moves = el("div", "set-editor-moves");
    const movesLabel = el("span", "set-editor-label", "Moves");
    const movesGrid = el("div", "moves-grid");
    movesGrid.append(...moveInputs);
    moves.append(movesLabel, movesGrid, movesList);

    // ── Stat Points table with live Lv. 50 stats
    const table = el("table", "sp-table");
    const thead = el("thead");
    const headRow = el("tr");
    ["Stat", "Base", "SP", "Lv. 50"].forEach((t) => headRow.append(el("th", "", t)));
    thead.append(headRow);
    const tbody = el("tbody");
    const spInputs = {};
    const baseCells = {};
    const statCells = {};
    STATS.forEach(([key, label]) => {
      const row = el("tr");
      const input = el("input");
      input.type = "number";
      input.min = 0;
      input.max = MAX_SP_STAT;
      input.step = 1;
      input.value = 0;
      input.setAttribute("aria-label", `${label} Stat Points`);
      input.addEventListener("input", updateStats);
      spInputs[key] = input;
      baseCells[key] = el("td", "num", "—");
      statCells[key] = el("td", "num stat-cell", "—");
      const inputCell = el("td");
      inputCell.append(input);
      row.append(el("th", "", label), baseCells[key], inputCell, statCells[key]);
      tbody.append(row);
    });
    table.append(thead, tbody);
    const spTotal = el("p", "sp-total");
    const spWrap = el("div", "sp-wrap");
    spWrap.append(table, spTotal);

    natureSelect.addEventListener("change", updateStats);

    card.append(legend, head, details, moves, spWrap);

    // ── Behaviour
    function updateStats() {
      const sp = readStatPoints();
      const total = Object.values(sp).reduce((a, b) => a + b, 0);
      spTotal.textContent = `Stat Points used: ${total} / ${MAX_SP_TOTAL}`;
      spTotal.classList.toggle("over", total > MAX_SP_TOTAL);

      const [up, down] = NATURES[natureSelect.value] || [];
      const values = base ? PKData.calcStats(base, sp, natureSelect.value) : null;
      STATS.forEach(([key]) => {
        baseCells[key].textContent = base ? base[key] : "—";
        statCells[key].textContent = values ? values[key] : "—";
        statCells[key].classList.toggle("up", key === up);
        statCells[key].classList.toggle("down", key === down);
        spInputs[key].classList.toggle("over", sp[key] > MAX_SP_STAT);
      });
    }

    function readStatPoints() {
      const sp = {};
      STATS.forEach(([key]) => {
        const n = Math.floor(Number(spInputs[key].value));
        sp[key] = Number.isFinite(n) && n > 0 ? n : 0;
      });
      return sp;
    }

    function loadPokemon() {
      const name = nameInput.value.trim();
      const token = ++loadToken;
      if (!name) {
        base = null;
        sprite.src = "/pokeball.png";
        status.textContent = "";
        abilitySelect.replaceChildren(new Option("— Choose a Pokémon first —", ""));
        movesList.replaceChildren();
        updateStats();
        return;
      }
      status.textContent = "Loading…";
      PKData.getPokemon(name)
        .then((p) => {
          if (token !== loadToken) return; // the user typed something newer
          if (!p) {
            base = null;
            sprite.src = "/pokeball.png";
            status.textContent = "Not found on PokeAPI";
            abilitySelect.replaceChildren(new Option("— Unknown Pokémon —", ""));
            movesList.replaceChildren();
            updateStats();
            return;
          }
          base = p.base;
          sprite.src = PKData.spriteUrl(p.id);
          status.textContent = p.types.map(PKData.pretty).join(" / ");

          const keep = pendingAbility || abilitySelect.value;
          pendingAbility = "";
          abilitySelect.replaceChildren(new Option("— None —", ""), ...p.abilities.map((a) => new Option(PKData.pretty(a), a)));
          if (p.abilities.includes(keep)) abilitySelect.value = keep;
          else if (p.abilities.length === 1) abilitySelect.value = p.abilities[0];

          movesList.replaceChildren(
            ...p.moves.map((m) => {
              const o = el("option");
              o.value = m;
              return o;
            })
          );
          updateStats();
        })
        .catch(() => {
          if (token === loadToken) status.textContent = "Couldn't reach PokeAPI";
        });
    }

    let typingTimer;
    nameInput.addEventListener("input", () => {
      clearTimeout(typingTimer);
      typingTimer = setTimeout(loadPokemon, 350);
    });
    nameInput.addEventListener("change", () => {
      clearTimeout(typingTimer);
      loadPokemon();
    });

    // Fill in an existing set
    if (set) {
      nameInput.value = set.pokemon || "";
      itemInput.value = set.item || "";
      natureSelect.value = set.nature || "";
      (set.moves || []).forEach((m, i) => {
        if (moveInputs[i]) moveInputs[i].value = m;
      });
      STATS.forEach(([key]) => (spInputs[key].value = (set.stat_points && set.stat_points[key]) || 0));
      loadPokemon();
    }
    updateStats();

    return {
      element: card,
      setIndex(i) {
        legend.textContent = `Pokémon ${i + 1}`;
      },
      focus() {
        nameInput.focus();
      },
      getValue() {
        return {
          pokemon: PKData.slug(nameInput.value),
          item: PKData.slug(itemInput.value),
          ability: abilitySelect.value,
          nature: natureSelect.value,
          moves: moveInputs.map((m) => PKData.slug(m.value)).filter(Boolean),
          stat_points: readStatPoints(),
        };
      },
    };
  }

  function create(container, { max = 6 } = {}) {
    PKData.pokemonDatalist();
    PKData.itemDatalist();

    const list = el("div", "set-editor-list");
    const addBtn = el("button", "btn-secondary add-pokemon", "+ Add Pokémon");
    addBtn.type = "button";
    container.replaceChildren(list, addBtn);

    const cards = [];

    function refresh() {
      addBtn.hidden = cards.length >= max;
      addBtn.textContent = `+ Add Pokémon (${cards.length}/${max})`;
      cards.forEach((c, i) => c.setIndex(i));
    }

    function addCard(set) {
      if (cards.length >= max) return null;
      const card = createCard(set, () => {
        cards.splice(cards.indexOf(card), 1);
        card.element.remove();
        if (!cards.length) addCard(); // always keep one empty card
        refresh();
      });
      cards.push(card);
      list.append(card.element);
      refresh();
      return card;
    }

    addBtn.addEventListener("click", () => {
      const card = addCard();
      if (card) card.focus();
    });

    return {
      setSets(sets) {
        cards.splice(0).forEach((c) => c.element.remove());
        const toAdd = sets && sets.length ? sets : [null];
        toAdd.forEach((s) => addCard(s));
      },
      getSets() {
        return cards.map((c) => c.getValue()).filter((s) => s.pokemon);
      },
    };
  }

  return { create };
})();
