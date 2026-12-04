// Handles the dark mode toggle
const toggleButton = document.getElementById("themeToggle");
const toggleLabel = document.getElementById("toggleLabel");

// Only run if the button exists on the page
if (toggleButton && toggleLabel) {
  // Check if the user already picked a theme before
  const savedTheme = localStorage.getItem("theme");

  // Apply the saved theme (or default to light)
  if (savedTheme === "dark") {
    document.body.classList.add("dark");
    toggleLabel.textContent = "Dark";
  }

  // When the button is clicked, switch the theme
  toggleButton.addEventListener("click", () => {
    const isDark = document.body.classList.toggle("dark");
    toggleLabel.textContent = isDark ? "Dark" : "Light";
    localStorage.setItem("theme", isDark ? "dark" : "light");
  });
}