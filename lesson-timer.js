/* The teacher and the embedded deck use the same deadline in this tab.
   Saving an absolute time also keeps a sleeping classroom laptop in sync. */
(() => {
  const preview = new URLSearchParams(location.search).get("preview") === "1";
  const key = () => preview ? "smell_preview_timer" : "smell_timer_" + (get("smell_teacher_code") || "practice");
  function get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }
  const initial = () => ({ seconds: 900, until: 0 });
  const read = () => { try { return JSON.parse(get(key())) || initial(); } catch { return initial(); } };
  let state = read(), room = key();
  const remaining = () => state.until ? Math.max(0, Math.ceil((state.until - Date.now())/1000)) : state.seconds;
  function save() {
    try { sessionStorage.setItem(key(), JSON.stringify(state)); } catch {}
    paint();
  }
  function change(action) {
    const seconds = remaining();
    if (action === "reset") state = initial();
    if (action === "add") {
      if (state.until && seconds) state.until += 60000;
      else state = { seconds: seconds + 60, until: 0 };
    }
    if (action === "toggle") state = state.until && seconds ? { seconds, until: 0 }
      : { seconds: seconds || 900, until: Date.now() + 1000 * (seconds || 900) };
    save();
  }
  function paint() {
    if (room !== key()) { room = key(); state = read(); }
    const seconds = remaining();
    if (seconds === 0 && state.until) { state = {seconds: 0, until: 0}; save(); return; }
    const label = [Math.floor(seconds/60), seconds % 60].map(n => String(n).padStart(2,"0")).join(":");
    document.querySelectorAll("[data-lesson-timer]").forEach(box => {
      if (!box.querySelector(".clock-value")) {
        box.innerHTML = '<div class="clock-value" role="timer" aria-label="남은 시간"></div><div class="clock-controls"><button data-clock="toggle"></button><button data-clock="add">+1분</button><button data-clock="reset">초기화</button></div>';
        box.querySelectorAll("[data-clock]").forEach(b => b.onclick = e => { e.stopPropagation(); change(b.dataset.clock); });
      }
      box.classList.toggle("time-low", seconds <= 60);
      const out = box.querySelector(".clock-value");
      if (out.textContent !== label) out.textContent = label;
      const toggle = box.querySelector('[data-clock=toggle]');
      const title = state.until ? "일시정지" : seconds === 0 ? "다시 시작" : seconds === 900 ? "시작" : "계속";
      if (toggle.textContent !== title) toggle.textContent = title;
    });
    document.querySelectorAll("[data-clock-badge]").forEach(el => {
      if (el.textContent !== label) el.textContent = label;
      el.hidden = !state.until && seconds === 900;
      el.classList.toggle("time-low",seconds <= 60);
    });
  }
  window.renderLessonTimer = paint;
  window.pauseLessonTimer = () => {
    paint();
    if (state.until) { state = { seconds: remaining(), until: 0 }; save(); }
  };
  addEventListener("storage", e => { if (e.key === key()) { state = read(); paint(); } });
  setInterval(paint, 500);
  paint();
})();
