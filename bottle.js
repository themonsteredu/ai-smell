/* The label is text so its number stays sharp at any classroom display size. */
function bottleSvg(label, state) {
  return `<div class="tile ${state || ""}" aria-hidden="true"><img src="assets/atelier.webp" alt=""><span>${String(Number(label)).padStart(2,"0")}</span></div>`;
}
