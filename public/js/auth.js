// auth.js — Runs on every page.
// Asks the server who is logged in, then shows the right nav links
// and the user's name in the header.

const PKtrack = {
  user: null,

  // Other scripts can wait on this to know if someone is logged in
  ready: fetch("/api/me", { credentials: "same-origin" })
    .then((res) => res.json())
    .then((me) => {
      if (me.loggedIn) {
        PKtrack.user = me;
        document.body.classList.add("logged-in");
        document.querySelectorAll("[data-username]").forEach((el) => {
          el.textContent = me.username; // textContent is safe from HTML injection
        });
      } else {
        document.body.classList.remove("logged-in");
      }
      return PKtrack.user;
    })
    .catch(() => null),

  // Small helpers shared by the page scripts
  spriteUrl(id) {
    return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;
  },

  prettyName(name) {
    return String(name).replace(/-/g, " ");
  },

  // "2026-12-02 05:03:26" (stored in UTC) -> "Dec 2, 2026, 12:03 AM" in the viewer's time zone
  formatTimestamp(sqlTime) {
    return new Date(sqlTime.replace(" ", "T") + "Z").toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  },

  formatDate(isoDate) {
    // "2026-11-27" -> "Nov 27, 2026" (parsed as a local date, not UTC)
    const [y, m, d] = isoDate.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  },
};
