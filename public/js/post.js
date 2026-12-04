// post.js — One shared team: view it, like it, comment, copy it, or (for the author) edit/delete it
const { el } = PKData;

const postId = Number(new URLSearchParams(location.search).get("id"));
const container = document.getElementById("post");
const statusEl = document.getElementById("postStatus");
const flash = document.getElementById("postFlash");

let post = null;

function show(text, type = "error") {
  flash.textContent = text;
  flash.className = `flash ${type}`;
}

function errorText(data) {
  return (data && data.errors ? data.errors : ["Something went wrong."]).join(" ");
}

async function loadPost() {
  if (!postId) {
    statusEl.textContent = "No post chosen. Pick one from the forum.";
    return;
  }
  try {
    await PKtrack.ready; // so we know if the viewer is logged in
    const res = await fetch(`/api/forum/posts/${postId}`);
    if (res.status === 404) {
      statusEl.textContent = "This post doesn't exist or was deleted.";
      return;
    }
    post = await res.json();
    statusEl.textContent = "";
    render();
  } catch {
    statusEl.textContent = "Couldn't load this post. Refresh to try again.";
  }
}

function render() {
  document.title = `${post.title} | PKtrack`;

  // ── Header: title, author, actions
  const header = el("section", "panel post-header");
  const title = el("h1", "post-title", post.title);
  const edited = post.updated_at !== post.created_at ? " · edited" : "";
  const meta = el("div", "match-meta", `Shared by ${post.username} · ${PKtrack.formatTimestamp(post.created_at)}${edited}`);
  const body = el("p", "post-body", post.body);
  if (!post.body) body.hidden = true;

  const actions = el("div", "btn-row");
  const likeBtn = el("button", "btn-secondary like-btn");
  likeBtn.type = "button";
  const updateLike = () => {
    likeBtn.textContent = `${post.likedByMe ? "♥ Liked" : "♡ Like"} · ${post.likes}`;
    likeBtn.classList.toggle("liked", post.likedByMe);
    likeBtn.setAttribute("aria-pressed", String(post.likedByMe));
  };
  updateLike();
  likeBtn.addEventListener("click", async () => {
    if (!PKtrack.user) return (location.href = "/login.html?error=login-required");
    const res = await fetch(`/api/forum/posts/${post.id}/like`, { method: "POST" });
    if (!res.ok) return show("Couldn't update your like. Try again.");
    const data = await res.json();
    post.likedByMe = data.liked;
    post.likes = data.likes;
    updateLike();
  });
  actions.append(likeBtn);

  if (PKtrack.user) {
    const copyBtn = el("button", "btn-secondary", "Copy to my teams");
    copyBtn.type = "button";
    copyBtn.addEventListener("click", async () => {
      copyBtn.disabled = true;
      const res = await fetch(`/api/forum/posts/${post.id}/copy`, { method: "POST" });
      const data = await res.json();
      copyBtn.disabled = false;
      if (!res.ok) return show(errorText(data));
      flash.className = "flash success";
      const link = el("a", "", "Open it in Teams");
      link.href = `/teams?edit=${data.id}`;
      flash.replaceChildren(`Saved as “${data.name}”. `, link);
    });
    actions.append(copyBtn);
  }

  if (post.isMine) {
    const editBtn = el("button", "btn-secondary", "Edit post");
    editBtn.type = "button";
    editBtn.addEventListener("click", () => openEdit(header, title, body));
    const deleteBtn = el("button", "btn-danger", "Delete post");
    deleteBtn.type = "button";
    deleteBtn.addEventListener("click", deletePost);
    actions.append(editBtn, deleteBtn);
  }

  header.append(title, meta, body, actions);

  // ── The team
  const teamSection = el("section", "panel");
  teamSection.append(el("h2", "", `${post.team_name} · ${post.team.length} Pokémon`));
  const grid = el("div", "set-view-grid");
  grid.append(...post.team.map(PKData.renderSetCard));
  teamSection.append(grid);

  // ── Comments
  const commentsSection = el("section", "panel");
  const commentsTitle = el("h2");
  const commentList = el("ul", "comment-list");
  const updateCount = () => {
    const n = commentList.childElementCount;
    commentsTitle.textContent = `Comments (${n})`;
  };
  post.comments.forEach((c) => commentList.append(commentItem(c, updateCount)));
  commentsSection.append(commentsTitle, commentList);
  updateCount();

  if (PKtrack.user) {
    const form = el("form", "auth-form comment-form");
    const textarea = el("textarea");
    textarea.id = "commentBody";
    textarea.maxLength = 1000;
    textarea.required = true;
    textarea.placeholder = "Say something about this team…";
    const label = el("label", "visually-hidden", "Add a comment");
    label.htmlFor = textarea.id;
    const field = el("div", "form-field");
    field.append(label, textarea);
    const submit = el("button", "btn-primary", "Post comment");
    submit.type = "submit";
    form.append(field, submit);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      submit.disabled = true;
      try {
        const res = await fetch(`/api/forum/posts/${post.id}/comments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body: textarea.value }),
        });
        const data = await res.json();
        if (!res.ok) return show(errorText(data));
        commentList.append(commentItem(data, updateCount));
        textarea.value = "";
        updateCount();
      } finally {
        submit.disabled = false;
      }
    });
    commentsSection.append(form);
  } else {
    const p = el("p", "muted");
    const link = el("a", "", "Log in");
    link.href = "/login.html";
    p.append(link, " to like, comment on or copy this team.");
    commentsSection.append(p);
  }

  container.replaceChildren(header, teamSection, commentsSection);
}

function commentItem(c, onRemoved) {
  const li = el("li", "comment");
  const head = el("div", "comment-head");
  head.append(el("strong", "", c.username), el("span", "muted", PKtrack.formatTimestamp(c.created_at)));
  if (c.canDelete) {
    const del = el("button", "btn-small btn-danger", "Delete");
    del.type = "button";
    del.addEventListener("click", async () => {
      if (!confirm("Delete this comment?")) return;
      const res = await fetch(`/api/forum/comments/${c.id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) return show("Couldn't delete that comment.");
      li.remove();
      onRemoved();
    });
    head.append(del);
  }
  li.append(head, el("p", "comment-body", c.body));
  return li;
}

// The author can change the title and description in place
function openEdit(header, titleEl, bodyEl) {
  const form = el("form", "auth-form");
  const titleInput = el("input");
  titleInput.id = "editTitle";
  titleInput.maxLength = 100;
  titleInput.required = true;
  titleInput.value = post.title;
  const bodyInput = el("textarea");
  bodyInput.id = "editBody";
  bodyInput.maxLength = 2000;
  bodyInput.value = post.body;
  const f1 = el("div", "form-field");
  const l1 = el("label", "", "Title");
  l1.htmlFor = titleInput.id;
  f1.append(l1, titleInput);
  const f2 = el("div", "form-field");
  const l2 = el("label", "", "Description");
  l2.htmlFor = bodyInput.id;
  f2.append(l2, bodyInput);
  const buttons = el("div", "btn-row");
  const save = el("button", "btn-primary", "Save");
  save.type = "submit";
  const cancel = el("button", "btn-secondary", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", render);
  buttons.append(save, cancel);
  form.append(f1, f2, buttons);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const res = await fetch(`/api/forum/posts/${post.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: titleInput.value, body: bodyInput.value }),
    });
    const data = await res.json();
    if (!res.ok) return show(errorText(data));
    post.title = data.title;
    post.body = data.body;
    post.updated_at = "edited";
    render();
    show("Post updated.", "success");
  });
  header.replaceChildren(form);
  titleInput.focus();
}

async function deletePost() {
  if (!confirm("Delete this post? Its likes and comments will be deleted too. This can't be undone.")) return;
  const res = await fetch(`/api/forum/posts/${post.id}`, { method: "DELETE" });
  if (!res.ok) return show("Couldn't delete the post. Try again.");
  location.href = "/forum.html?deleted=1";
}

loadPost();
