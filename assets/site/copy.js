const address = document.getElementById("address");
const button = document.getElementById("copy");
const status = document.getElementById("copy-status");

address.addEventListener("focus", () => address.select());

if (navigator.clipboard?.writeText) {
  button.hidden = false;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(address.value);
      status.textContent = "URL copied.";
    } catch {
      address.focus();
      address.select();
      status.textContent = "URL selected. Use your device’s copy command.";
    }
  });
}
