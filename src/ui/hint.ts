// A tip line in the upper middle of the screen. [X] in the text is drawn as an amber key.
// Same look as the other on-screen text: small monospace, light grey, soft shadow, no card.
let el: HTMLDivElement | null = null;
let current = "";
let hideAt = 0;

function ensure() {
  if (el) return el;
  el = document.createElement("div");
  el.id = "hint";
  el.style.cssText =
    "position: fixed; left: 50%; top: 23%; transform: translateX(-50%); max-width: 62ch; text-align: center;" +
    "pointer-events: none; opacity: 0; transition: opacity 0.25s; font-family: monospace; font-size: 15px;" +
    "line-height: 1.7; color: #cfd3d6; text-shadow: 0 0 4px #000, 0 0 2px #000;";
  document.body.insertBefore(el, document.getElementById("start"));
  return el;
}

// Show `text` for `seconds` (of real time). Showing the same text again just keeps it up.
export function showHint(text: string, seconds: number) {
  const div = ensure();
  if (text !== current) {
    current = text;
    div.replaceChildren(
      ...text.split(/(\[[^\]]+\])/).map((part) => {
        if (!part.startsWith("[")) return document.createTextNode(part);
        const key = document.createElement("span");
        key.textContent = part.slice(1, -1);
        key.style.cssText = "color: #ffb070; padding: 0 2px;";
        return key;
      }),
    );
  }
  div.style.opacity = "1";
  hideAt = performance.now() + seconds * 1000;
}

export function hideHint() {
  if (el) el.style.opacity = "0";
  current = "";
}

// Call every frame: fades the tip out when its time is up.
export function tickHint() {
  if (el && current && performance.now() > hideAt) hideHint();
}
