/* 번호가 붙은 갈색 유리병 그림. state: "" (기본) | "hit" (맞힘) | "out" (도전 끝) */
function bottleSvg(label, state) {
  return `<svg class="bottle-svg ${state || ""}" viewBox="0 0 80 132" aria-hidden="true">
    <rect class="cap" x="29" y="2" width="22" height="15" rx="3"/>
    <rect class="neck" x="33" y="17" width="14" height="13"/>
    <path class="glass" d="M33 28h14c0 9 23 10 23 26v64a10 10 0 0 1-10 10H20a10 10 0 0 1-10-10V54c0-16 23-17 23-26z"/>
    <rect class="shine" x="17" y="58" width="6" height="56" rx="3"/>
    <rect class="tagpaper" x="24" y="66" width="36" height="38" rx="2"/>
    <text class="num" x="42" y="95">${label}</text>
  </svg>`;
}
