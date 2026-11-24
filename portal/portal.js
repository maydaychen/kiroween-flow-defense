const copyBtn = document.getElementById("copyPromptBtn");
const promptEl = document.getElementById("kiroPrompt");

if (copyBtn instanceof HTMLButtonElement && promptEl) {
  let resetTimer = 0;
  copyBtn.addEventListener("click", () => {
    window.clearTimeout(resetTimer);
    const text = promptEl.textContent ?? "";
    if (!navigator.clipboard?.writeText) {
      copyBtn.textContent = "Clipboard unavailable";
      resetTimer = window.setTimeout(() => {
        copyBtn.textContent = "Copy Kiro Prompt";
      }, 2000);
      return;
    }
    void navigator.clipboard.writeText(text).then(
      () => {
        copyBtn.textContent = "Copied Prompt!";
        resetTimer = window.setTimeout(() => {
          copyBtn.textContent = "Copy Kiro Prompt";
        }, 2000);
      },
      () => {
        copyBtn.textContent = "Copy failed";
        resetTimer = window.setTimeout(() => {
          copyBtn.textContent = "Copy Kiro Prompt";
        }, 2000);
      }
    );
  });
}

for (const img of document.querySelectorAll(".shot-frame img")) {
  if (img instanceof HTMLImageElement) {
    img.addEventListener("error", () => {
      img.style.display = "none";
    });
  }
}
