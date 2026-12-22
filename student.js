"use strict";

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[c]);
const app = $("app");
const KEY = "smell_game_v1";
const BOTTLES = [1, 2, 3, 4, 5];
const POINTS = [3, 2, 1];
const WORDS = [
  ["닮은 것", ["과일", "꽃", "풀", "나무", "사탕", "비누", "약"]],
  ["느낌", ["시원하다", "따뜻하다", "가볍다", "묵직하다", "톡 쏜다", "부드럽다"]],
  ["맛", ["달다", "시다", "쓰다", "맵다"]],
  ["세기", ["은은하다", "진하다", "코를 찌른다"]],
  ["장소", ["숲", "욕실", "부엌", "빵집", "병원"]],
];
const ERR = {
  NO_ROOM: "수업 코드를 다시 확인해 주세요.",
  BAD_NICK: "별명은 두 글자 이상 적어 주세요.",
  BAD_TEAM: "우리 모둠을 골라 주세요.",
  NICK_TAKEN: "이미 쓰고 있는 별명이에요. 다른 별명을 써 보세요.",
  NO_PLAYER: "입장 정보를 찾지 못했어요. 다시 들어와 주세요.",
  NO_KEY: "AI 연결을 준비하고 있어요. 선생님께 알려 주세요.",
  API_ERROR: "AI가 잠깐 답을 못 했어요. 다시 보내 주세요.",
  EMPTY: "AI가 잠깐 답을 못 했어요. 다시 보내 주세요.",
  DB_NOT_READY: "수업을 불러올 수 없어요. 선생님께 알려 주세요.",
  SERVER_ERROR: "잠깐 문제가 생겼어요. 다시 시도해 주세요.",
  NETWORK: "인터넷 연결을 확인해 주세요.",
  TOO_SHORT: "띄어쓰기를 정리한 뒤 열 글자 이상 적어 주세요.",
};

const paths = {
  next: "M4 12h16m-7-7 7 7-7 7",
  back: "M20 12H4m7-7-7 7 7 7",
  check: "m5 12 5 5 9-10",
  drop: "M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13ZM9 15q0 2 2 3",
  pen: "m15 5 4 4M4 20l5-1L21 7l-4-4L5 15ZM4 20h16",
  star: "m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z",
};
function icon(name) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
    stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}

let me = null, attempts = [], revealed = false, answers = [], cur = null, draft = {};
let gameEnded = false, tarotOpen = false;
let busy = false, timer, revision = 0;
const of = n => attempts.filter(a => a.scent_no === n);
const points = n => POINTS[of(n).find(a => a.correct)?.attempt_no - 1] || 0;
const finished = n => points(n) > 0 || of(n).length >= POINTS.length;
const total = () => BOTTLES.reduce((sum, n) => sum + points(n), 0);
const credentials = () => ({ code: me.code, nickname: me.nickname, token: me.token });
const draftKey = () => KEY + "_draft_" + me.code + "_" + me.token;
function load(storage) {
  try { return JSON.parse(window[storage].getItem(KEY)); } catch { return null; }
}
function rememberTab() {
  try { sessionStorage.setItem(KEY, JSON.stringify(me)); } catch {}
}
function saveDraft() {
  try { sessionStorage.setItem(draftKey(), JSON.stringify(draft)); } catch {}
}
function forget() {
  stopSync();
  try {
    if (me) sessionStorage.removeItem(draftKey());
    if (load("sessionStorage")?.token === me?.token) sessionStorage.removeItem(KEY);
    if (load("localStorage")?.token === me?.token) localStorage.removeItem(KEY);
  } catch {}
  me = null; cur = null; attempts = []; draft = {}; revealed = false; answers = [];
  gameEnded = tarotOpen = false;
  $("identity").textContent = "학생용";
  $("sync").classList.add("hidden");
}
function screen(html) {
  app.innerHTML = html;
  window.scrollTo(0, 0);
  app.focus({ preventScroll: true });
}
function message(id, text) {
  $(id).textContent = text;
  $(id).classList.toggle("hidden", !text);
}

async function api(action, data) {
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), action === "guess" ? 35000 : 12000);
  try {
    const res = await fetch("/api/game", {
      method: "POST", headers: { "content-type": "application/json" },
      signal: ctrl.signal, body: JSON.stringify({ action, ...data })
    });
    return await res.json();
  } catch {
    return { error: "NETWORK" };
  } finally {
    clearTimeout(timeout);
  }
}

/* 수업 입장 — QR 코드는 바로 모둠 선택으로 연결합니다. */
function joinScreen(code = "", teams = null, msg = "") {
  screen(`
    <div class="join">
      <section class="join-hero">
        <h1>AI는 이 향을<br>맞힐 수 있을까?</h1>
        <p>향을 맡고 글로 표현해 보세요.<br>AI가 여러분의 설명을 읽고 향을 맞혀요.</p>
      </section>
      <form id="join" class="join-form" novalidate>
        <h2>수업 입장</h2>
        ${teams ? `
          <div class="verified">${icon("check")} 수업 코드 <strong>${esc(code)}</strong>
            <button class="text-action" type="button" id="change">바꾸기</button>
          </div>
          <fieldset id="teamBox">
            <legend>우리 모둠</legend>
            <div class="chips" id="teams">
              ${teams.map(t => `<label class="team">
                <input type="radio" name="team" value="${esc(t)}" ${teams.length === 1 ? "checked" : ""}>
                <span class="chip" data-team="${esc(t)}">${esc(t)}</span></label>`).join("")}
            </div>
          </fieldset>
          <div id="nickBox">
            <label for="nick">별명 <small>2~10글자</small></label>
            <input class="input" id="nick" maxlength="10" placeholder="실제 이름 대신 별명을 써 주세요" autocomplete="off">
          </div>` : `
          <div class="entry-code">
            <label for="code">수업 코드</label>
            <input class="input" id="code" inputmode="numeric" autocomplete="off" maxlength="4"
              placeholder="숫자 4자리" value="${esc(code)}">
            <p class="note">선생님 화면에 보이는 숫자를 입력하세요.</p>
          </div>`}
        <p id="jmsg" role="alert" class="msg ${msg ? "" : "hidden"}">${esc(msg)}</p>
        <button class="btn block" type="submit" id="go">${teams ? "시작하기" : "코드 확인"} ${icon("next")}</button>
      </form>
    </div>`);
  if ($("change")) $("change").onclick = () => {
    joinScreen(code);
    $("code").select();
  };
  $("join").onsubmit = async e => {
    e.preventDefault();
    if ($("go").disabled) return;
    if (!teams) {
      const value = $("code").value.trim();
      if (!/^\d{4}$/.test(value)) return message("jmsg", "수업 코드 네 자리를 입력해 주세요.");
      $("go").disabled = $("code").disabled = true;
      $("go").textContent = "수업을 확인하고 있어요…";
      return lookup(value);
    }
    const team = new FormData($("join")).get("team");
    const nickname = $("nick").value.trim().replace(/\s+/g, " ");
    if (!team) return message("jmsg", ERR.BAD_TEAM);
    if (nickname.length < 2) return message("jmsg", ERR.BAD_NICK);
    $("join").querySelectorAll("button,input").forEach(el => el.disabled = true);
    $("go").textContent = "입장하고 있어요…";
    const out = await api("join", { code, nickname, team });
    if (out.error) {
      $("join").querySelectorAll("button,input").forEach(el => el.disabled = false);
      $("go").innerHTML = "시작하기 " + icon("next");
      return message("jmsg", ERR[out.error] || ERR.SERVER_ERROR);
    }
    me = { code, nickname: out.nickname, team: out.team, token: out.token };
    try { localStorage.setItem(KEY, JSON.stringify(me)); } catch {}
    // QR로 입장한 뒤 다른 코드를 골라도 새로고침하면 현재 수업을 이어갑니다.
    if (location.search) history.replaceState(null, "", "?code=" + code);
    resume();
  };
}
async function lookup(code) {
  const out = await api("info", { code });
  if (out.error) return joinScreen(code, null, ERR[out.error] || ERR.SERVER_ERROR);
  joinScreen(code, out.teams);
}
function leave(msg = "") {
  const code = me.code;
  forget();
  joinScreen(code, null, msg);
}

/* 열린 화면이 바뀌어도 입력을 유지합니다. 전송 전의 응답은 반영하지 않습니다. */
function stopSync() {
  clearTimeout(timer);
  revision++;
}
function hideActivity() {
  tarotOpen = false;
  document.querySelector(".further")?.remove();
}
function scheduleSync() {
  if (me && !busy && !document.hidden) {
    clearTimeout(timer);
    timer = setTimeout(() => sync(true), 5000 + Math.random() * 1000);
  }
}
async function sync(statusOnly = false) {
  if (!me || busy) return;
  stopSync();
  const id = revision;
  const out = await api(statusOnly ? "status" : "state", credentials());
  if (id !== revision) return;
  if (out.error === "NO_ROOM" || out.error === "NO_PLAYER") return leave(ERR[out.error]);
  if (out.error) {
    hideActivity();
    if (!$("leave")) {
      screen(`<div class="pending"><h1>수업을 불러오지 못했어요</h1>
        <p>${esc(ERR[out.error] || ERR.SERVER_ERROR)}</p>
        <button class="btn" id="retry">다시 연결</button>
        <button class="text-action" id="switch">다른 수업</button></div>`);
      $("retry").onclick = resume;
      $("switch").onclick = () => leave();
      return;
    }
    message("sync", "수업 연결을 다시 확인하고 있어요. 작성 중인 글은 그대로 남아 있어요.");
  } else {
    message("sync", "");
    const wasRevealed = revealed, count = attempts.length, hadAnswers = answers.length;
    const wasEnded = gameEnded, wasOpen = tarotOpen;
    if (!statusOnly) attempts = (out.attempts || []).sort((a, b) => a.attempt_no - b.attempt_no);
    revealed = Boolean(out.revealed);
    answers = revealed ? out.answers || [] : [];
    gameEnded = out.gameEnded === true;
    tarotOpen = gameEnded && out.tarotOpen === true;
    if (!$("leave")) {
      $("identity").innerHTML = `<span class="class-id">수업 ${esc(me.code)}</span>
        <span class="student-name">${esc(me.team)} 모둠 <strong>${esc(me.nickname)}</strong></span>
        <button class="text-action" id="leave">나가기</button>`;
      $("leave").onclick = () => {
        if (!busy && confirm("수업에서 나갈까요? 점수는 남지만 같은 별명으로 다시 들어올 수 없어요.")) leave();
      };
      home();
    } else if (wasRevealed !== revealed || hadAnswers !== answers.length || wasEnded !== gameEnded || wasOpen !== tarotOpen) home();
    else if (count !== attempts.length) cur ? scentScreen(cur) : home();
  }
  scheduleSync();
}
function resume() {
  rememberTab();
  screen('<p class="pending" role="status">수업을 불러오는 중이에요.</p>');
  try { draft = JSON.parse(sessionStorage.getItem(draftKey())) || {}; } catch {}
  sync();
}
function suspend() {
  if (!$("leave")) return;
  stopSync();
  hideActivity();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) suspend();
  else if ($("leave")) sync();
});
window.addEventListener("pagehide", suspend);
window.addEventListener("pageshow", e => { if (e.persisted && $("leave")) sync(); });
window.addEventListener("online", () => { if ($("leave")) sync(); });

/* 다섯 병과 개인 진행도 */
function score() {
  const done = BOTTLES.filter(finished).length;
  return `<div class="score"><span>내 점수</span> <b>${total()}</b><span> / 15점</span>
    <div class="meter" role="img" aria-label="5개 중 ${done}개 완료">
      ${BOTTLES.map(n => `<i class="${finished(n) ? "filled" : ""}"></i>`).join("")}
    </div></div>`;
}
function pick(n) {
  const pts = points(n);
  const label = pts ? `성공 +${pts}점` : finished(n) ? "도전 완료" :
    gameEnded ? (of(n).length ? "기록 보기" : "기록 없음") : of(n).length ?
    `${POINTS.length - of(n).length}회 남음` : draft[n] ? "이어서 쓰기" : "도전하기";
  const state = pts ? "hit" : finished(n) ? "out" : "";
  const name = revealed ? answers[n - 1] || "공개 중" : label;
  return `<button class="pick ${state}" data-no="${n}" aria-label="${n}번 향, ${esc(name)}">
    ${bottleSvg(n, state)}
    <span class="caption"><b>${n}번 향</b> <span>${esc(name)}</span>${icon(pts && !revealed ? "check" : "next")}</span>
  </button>`;
}
function home() {
  cur = null;
  const done = BOTTLES.every(finished);
  screen(`
    <div class="home-heading">
      <div><h1>${gameEnded ? "향 맞히기가 끝났어요" : revealed ? "다섯 가지 향의 정답" : done ? "다섯 병을 모두 마쳤어요!" : "어떤 향을 맡아 볼까요?"}</h1>
      <p>${gameEnded ? "병을 누르면 내가 쓴 설명을 다시 볼 수 있어요." :
        revealed ? "정답 공개 중에는 도전이 잠시 멈춰요. 병을 눌러 내가 쓴 설명을 읽어 보세요." :
        done ? "내가 쓴 설명과 친구들의 설명을 비교해 보세요." : "시향지와 같은 번호의 병을 골라 주세요."}</p></div>
      ${score()}
    </div>
    ${tarotOpen ? `
      <div class="further"><h2>내 마음과 어울리는 향은?</h2>
        <a id="tarot" href="tarot.html" class="btn">마음의 향기 타로 ${icon("next")}</a></div>` : ""}
    <div class="shelf">${BOTTLES.map(pick).join("")}</div>
    ${done || revealed || gameEnded ? "" : `
      <section class="tips" aria-label="도전 방법">
        <div>${icon("drop")}<h2>시향지로 맡기</h2><p>병에 코를 대지 않아요. 다른 향을 맡기 전에 코를 잠시 쉬게 해 주세요.</p></div>
        <div>${icon("pen")}<h2>향 이름은 비밀</h2><p>향료 이름 대신 닮은 것, 느낌, 세기를 한 문장에 담아 보세요.</p></div>
        <div>${icon("star")}<h2>한 병에 세 번 도전</h2><p>AI가 첫 번째에 맞히면 3점, 두 번째는 2점, 세 번째는 1점이에요.</p></div>
      </section>`}`);
  if ($("tarot")) $("tarot").onclick = rememberTab;
  document.querySelectorAll(".pick").forEach(b => b.onclick = () => scentScreen(Number(b.dataset.no)));
}

/* 설명 쓰기와 AI 피드백 */
function feedback(a, latest) {
  const title = a.correct ? `AI가 맞혔어요! +${POINTS[a.attempt_no - 1]}점` :
    a.ai_guess ? `AI가 고른 오답 · ${esc(a.ai_guess)}` : "AI가 향을 맞히지 못했어요.";
  return `<div class="reply ${a.correct ? "hit" : ""}">
    <small>${a.attempt_no}번째 설명</small><p class="said">${esc(a.description)}</p>
    <strong>${title}</strong>
    ${a.ai_reason ? `<p>${esc(a.ai_reason)}</p>` : ""}
    ${a.ai_ask && !a.correct && (!latest || (!revealed && !gameEnded && !finished(cur))) ? `<p class="ask">${esc(a.ai_ask)}</p>` : ""}
  </div>`;
}
function editor(n) {
  const a = of(n), retry = a.length > 0;
  return `<section class="editor">
    <div class="edit-heading"><label for="desc">${retry ? "단서를 더해 다시 써 볼까요?" : "향을 글로 설명해 보세요"}</label>
      <span>${POINTS.length - a.length}회 남음</span></div>
    <p class="hint">향료 이름은 빼고, 열 글자 이상 써 주세요.</p>
    <div class="writing">
      <textarea class="input" id="desc" maxlength="200" rows="3" placeholder="무엇과 닮았나요? 어떤 느낌인가요? 얼마나 진한가요?">${esc(draft[n] ?? a.at(-1)?.description)}</textarea>
      <span id="cnt"></span>
    </div>
    <div class="helper">
      <p>낱말을 눌러 문장을 만들어 보세요.</p>
      <div class="categories" role="group" aria-label="낱말 종류">
        ${WORDS.map(([name], i) => `<button data-group="${i}" aria-pressed="${i === 0}">${name}</button>`).join("")}
      </div>
      <div id="wordbank"></div>
    </div>
    <p id="smsg" class="msg hidden" role="alert"></p>
    <button class="btn block" id="send">${retry ? "AI에게 다시 보내기" : "AI에게 보내기"} ${icon("next")}</button>
  </section>`;
}
function result(n, next) {
  const title = revealed ? `${n}번 향 · ${esc(answers[n - 1] || "정답을 불러오는 중")}` :
    gameEnded ? "향 맞히기가 끝났어요" : points(n) ? "내 설명으로 AI가 향을 찾았어요!" : "세 번의 도전을 마쳤어요";
  const subtitle = gameEnded && !of(n).length ? "이 향에 남긴 설명이 없어요." :
    revealed || gameEnded ? "향이 떠오르게 하는 단어는 무엇이었나요?" :
    next ? "다른 향을 맡기 전에 잠깐 쉬어 주세요." : "다섯 병을 모두 마쳤어요. 내 기록을 살펴보세요.";
  return `<section class="outcome"><h2>${title}</h2><p>${subtitle}</p>
    <button class="btn" id="forward">${!next ? "다섯 병 한눈에 보기" : `${next}번 향에 도전하기`} ${icon("next")}</button></section>`;
}
function scentScreen(n) {
  cur = n;
  const a = of(n), closed = finished(n) || revealed || gameEnded;
  const next = !revealed && !gameEnded && [...BOTTLES.slice(n), ...BOTTLES.slice(0, n - 1)].find(i => !finished(i));
  const history = a.slice(0, -1).reverse();
  screen(`
    <div class="detail-bar"><button class="text-action" id="back">${icon("back")} 병 고르기</button>${score()}</div>
    <div class="desk">
      <aside class="sample ${a.length ? "has-reply" : ""}">
        <div class="sample-title">
          ${bottleSvg(n, points(n) ? "hit" : finished(n) ? "out" : "")}
          <div><h1>${n}번 향</h1>
            <p>${revealed ? "정답 공개" : gameEnded ? "게임 종료" : closed ? "도전 완료" : `${a.length + 1}번째 도전 · 성공 시 ${POINTS[a.length]}점`}</p></div>
        </div>
        ${a.length ? feedback(a.at(-1), true) : ""}
      </aside>
      ${closed ? result(n, next) : editor(n)}
    </div>
    ${history.length ? `<details class="history"><summary>이전 도전 기록 ${history.length}개</summary>
      ${history.map(x => feedback(x, false)).join("")}</details>` : ""}`);
  $("back").onclick = home;
  if (closed) {
    $("forward").onclick = () => {
      if (next) scentScreen(next);
      else home();
    };
    return;
  }
  const ta = $("desc");
  function update() {
    draft[n] = ta.value;
    saveDraft();
    $("cnt").textContent = ta.value.length + " / 200";
    message("smsg", "");
  }
  ta.oninput = update;
  $("cnt").textContent = ta.value.length + " / 200";
  function words(group) {
    document.querySelectorAll("[data-group]").forEach(b => b.setAttribute("aria-pressed", Number(b.dataset.group) === group));
    $("wordbank").innerHTML = WORDS[group][1].map(w => `<button class="word">${w}</button>`).join("");
    document.querySelectorAll(".word").forEach(b => b.onclick = () => {
      const prefix = ta.value && !/\s$/.test(ta.value) ? " " : "";
      const text = ta.value + prefix + b.textContent;
      if (text.length > 200) return message("smsg", "200글자까지만 적을 수 있어요.");
      ta.value = text + (text.length < 200 ? " " : "");
      update();
      ta.scrollTop = ta.scrollHeight;
    });
  }
  document.querySelectorAll("[data-group]").forEach(b => b.onclick = () => words(Number(b.dataset.group)));
  words(0);
  $("send").onclick = send;
}

async function send() {
  if (busy || revealed || gameEnded || !cur || finished(cur)) return;
  const n = cur, text = $("desc").value.trim().replace(/\s+/g, " ");
  if (text.length < 10) return message("smsg", "조금 더 자세히 써 주세요. 열 글자 이상이 필요해요.");
  busy = true;
  stopSync();
  message("smsg", "");
  const btn = $("send"), label = btn.innerHTML;
  document.querySelectorAll("button, textarea").forEach(el => el.disabled = true);
  btn.innerHTML = 'AI가 읽고 있어요 <span class="dots"><i></i><i></i><i></i></span>';
  const out = await api("guess", { ...credentials(), scent_no: n, description: text });
  if (out.error === "NO_PLAYER" || out.error === "NO_ROOM") {
    busy = false;
    return leave(ERR[out.error]);
  }
  if (!out.error) {
    attempts.push({ scent_no: n, attempt_no: out.attempt_no, correct: out.correct,
      description: text, ai_reason: out.reason, ai_ask: out.ask, ai_guess: out.guess });
    if (finished(n)) { delete draft[n]; saveDraft(); }
  }
  if (out.error === "REVEALED") revealed = true;
  if (out.error === "GAME_ENDED") gameEnded = true;
  busy = false;
  document.querySelectorAll("button, textarea").forEach(el => el.disabled = false);
  btn.innerHTML = label;
  if (revealed || gameEnded) home();
  else if (!out.error) scentScreen(n);
  else if (out.error !== "DONE") {
    const msg = out.error === "BANNED" ? `‘${out.word}’ 같은 향료 이름은 빼고 설명해 주세요.` : ERR[out.error] || ERR.SERVER_ERROR;
    message("smsg", msg);
  }
  if (["DONE", "REVEALED", "GAME_ENDED", "NETWORK"].includes(out.error)) {
    btn.disabled = true;
    await sync();
    btn.disabled = false;
  } else scheduleSync();
}

(function start() {
  const preset = new URLSearchParams(location.search).get("code") || "";
  const saved = [load("sessionStorage"), load("localStorage")].find(
    session => session?.code && session.token && (!preset || String(session.code) === preset)
  );
  if (saved) {
    me = saved;
    return resume();
  }
  if (/^\d{4}$/.test(preset)) return lookup(preset);
  joinScreen();
})();
