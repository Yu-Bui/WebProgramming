// forms.js — Shows messages on the login and register pages.
// The server redirects with things like ?error=taken, and we turn that
// code into a friendly sentence. Only known codes are shown.

const flash = document.getElementById("flash");
const params = new URLSearchParams(window.location.search);

const errorMessages = {
  invalid: "Invalid username or password.",
  "login-required": "Please log in to view that page.",
  missing: "Please fill in every field.",
  username: "Usernames must be 3–50 characters: letters, numbers, _ . or -",
  email: "Please enter a valid e-mail address.",
  password: "Passwords must be at least 8 characters.",
  taken: "That username is already taken.",
};

const successMessages = {
  registered: "Account created! You can log in now.",
  loggedout: "You have been logged out.",
  deleted: "Your account has been deleted.",
};

if (flash) {
  const errorCode = params.get("error");
  if (errorCode && errorMessages[errorCode]) {
    flash.textContent = errorMessages[errorCode];
    flash.className = "flash error";
  } else {
    for (const key of Object.keys(successMessages)) {
      if (params.has(key)) {
        flash.textContent = successMessages[key];
        flash.className = "flash success";
        break;
      }
    }
  }
}
