// profile.js — Shows account details, lets the user change their e-mail
// or delete their account.

const flash = document.getElementById("profileFlash");

function show(text, type) {
  flash.textContent = text;
  flash.className = `flash ${type}`;
}

async function loadProfile() {
  try {
    const res = await fetch("/api/profile");
    if (res.status === 401) return (location.href = "/login.html?error=login-required");
    const p = await res.json();

    document.getElementById("profileEmail").textContent = p.email;
    // created_at is stored in UTC like "2026-11-27 23:40:00"
    document.getElementById("profileSince").textContent = new Date(p.created_at.replace(" ", "T") + "Z").toLocaleDateString(
      undefined,
      { year: "numeric", month: "long", day: "numeric" }
    );
    document.getElementById("profileMatches").textContent = p.totalMatches;
    document.getElementById("profileWinRate").textContent = p.totalMatches
      ? `${Math.round((p.wins / p.totalMatches) * 100)}%`
      : "—";
    document.getElementById("profileTeams").textContent = p.teams;
    document.getElementById("profilePosts").textContent = p.posts;
    document.getElementById("newEmail").value = p.email;
  } catch {
    show("Couldn't load your profile. Refresh to try again.", "error");
  }
}

document.getElementById("emailForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = document.getElementById("newEmail").value;
  try {
    const res = await fetch("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = await res.json();
    if (!res.ok) return show((data.errors || ["Something went wrong."]).join(" "), "error");
    document.getElementById("profileEmail").textContent = data.email;
    show("E-mail updated.", "success");
  } catch {
    show("Couldn't reach the server. Try again.", "error");
  }
});

document.getElementById("deleteAccount").addEventListener("click", async () => {
  const username = PKtrack.user ? PKtrack.user.username : "";
  const typed = prompt(
    `This permanently deletes your account, teams, matches, forum posts and comments.\n\nType your username (${username}) to confirm:`
  );
  if (typed === null) return;
  if (typed.trim().toLowerCase() !== username.toLowerCase()) {
    return show("Username didn't match, so nothing was deleted.", "error");
  }
  try {
    const res = await fetch("/api/account", { method: "DELETE" });
    if (!res.ok) throw new Error();
    location.href = "/login.html?deleted=1";
  } catch {
    show("Couldn't delete your account. Try again.", "error");
  }
});

loadProfile();
