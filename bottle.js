/* 번호 칸. state: "" (기본) | "hit" (맞힘) | "out" (도전 끝) */
function bottleSvg(label, state) {
  return `<div class="tile ${state || ""}" aria-hidden="true">${label}</div>`;
}
