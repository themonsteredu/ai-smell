"use strict";
const $ = id => document.getElementById(id);
const app = $("app");
const PKEY = "smell_teacher_pass", CKEY = "smell_teacher_code", RKEY = "smell_teacher_rate";
const SCENTS = ["레몬", "자몽", "오렌지", "만다린", "민트", "유칼립투스", "로즈마리", "편백", "시더우드", "라벤더", "코튼", "로즈", "바닐라", "베르가못"];
const DEFAULT_PICK = ["레몬", "오렌지", "민트", "라벤더", "편백"];
const DEFAULT_TEAMS = "도서관, 보건실, 교실, 휴게실, 화장실";
const TABS = [["slides","수업 슬라이드"],["practice","함께 연습"],["join","학생 활동"],["notes","설명 비교"],["rank","점수판"]];
const paths = {
  back:"M20 12H4m7 7-7-7 7-7", next:"M4 12h16m-7-7 7 7-7 7",
  full:"M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
  more:"M5 11v2m7-2v2m7-2v2",
  users:"M14 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M16 4a4 4 0 0 1 0 7m1 3a6 6 0 0 1 5 6",
  qr:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h4m0-3v1m-7 3v3h3m3 0h1",
  copy:"M8 8h13v13H8zM4 16H3V3h13v1",
  close:"m5 5 14 14M5 19 19 5",
};
const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[key]}"/></svg>`;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const sget = k => { try {return sessionStorage.getItem(k) || "";} catch {return "";} };
const sset = (k,v) => {try {sessionStorage.setItem(k,v);} catch {}};
const num = n => Number(n).toLocaleString("ko-KR");
const logo = '<a class="studio-brand" href="index.html"><span class="studio-logo">MOAKIT</span><span>조향사 진로체험</span></a>';
const ERR = {
  BAD_PASS:"비밀번호가 맞지 않아요. 다시 입력해 주세요.",
  NO_ROOM:"수업을 찾지 못했어요. 수업 코드를 확인해 주세요.",
  GAME_ACTIVE:"향 맞히기 게임을 먼저 종료해 주세요.",
  BAD_SCENTS:"병마다 서로 다른 향료를 골라 주세요.",
  BAD_TEAMS:"서로 다른 모둠 이름을 1~8개 적어 주세요. 한 모둠 이름은 12자까지예요.",
  TOO_FEW:"이 병에 대한 설명이 세 개 이상 모이면 정리할 수 있어요.",
  TOO_SHORT:"네 글자 이상 적어 주세요.",
  NO_KEY:"AI 연결을 준비해 주세요. 설정에서 연결 상태를 확인할 수 있어요.",
  API_ERROR:"AI가 답하지 못했어요. 잠시 후 다시 보내 주세요.",
  EMPTY:"AI의 답을 읽을 수 없어요. 다시 시도해 주세요.",
  DB_NOT_READY:"수업 저장소 연결을 확인해 주세요.",
  SERVER_ERROR:"요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.",
  NETWORK:"연결이 지연되고 있어요. 인터넷 연결을 확인해 주세요."
};
let pass = sget(PKEY), code = "", board, tab, page = 1, roomVersion = 0, pollId;
let scentNo, coach, coachBusy, practiceBusy, practiceDraft, practiceMsg, tries, notesMsg, revealing, changingPhase;
async function api(action,data = {}) {
  const abort = new AbortController();
  const timeout = setTimeout(()=>abort.abort(), 32000);
  try {
    const r = await fetch("/api/game",{method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({action,pass,code,...data}),signal:abort.signal});
    return await r.json();
  } catch { return {error:"NETWORK"}; }
  finally { clearTimeout(timeout); }
}
function errorText(out){ return ERR[out.error] || ERR.SERVER_ERROR; }
function message(id, text) {
  const el = $(id);
  if (el) {el.textContent = text; el.hidden = !text;}
}
function ask(title, detail, yes) {
  const d = $("confirm");
  $("question").textContent = title;
  $("explain").textContent = detail;
  $("agree").textContent = yes;
  d.returnValue = "no"; d.showModal();
  return new Promise(resolve => d.onclose = () => resolve(d.returnValue === "yes"));
}
function clearRoom() {
  clearTimeout(pollId);
  roomVersion++;
  board = null;
  code = "";
  document.body.classList.remove("in-room");
}
function logOut() {
  sset(PKEY, ""); sset(CKEY, ""); pass = "";
  history.replaceState(null, "", location.pathname);
  gate();
}
function gate(problem="") {
  clearRoom();
  app.innerHTML = `
    <header class="studio-head">${logo}<a class="plain" href="index.html">${icon("back")} 처음으로</a></header>
    <section class="signin">
      <div class="photo"><img src="assets/perfumer.webp" alt="피펫으로 향료를 덜어 내는 모습"></div>
      <form id="auth">
        <div class="kicker">조향사 진로체험 · 45분</div>
        <h1>선생님 입장</h1>
        <p>수업 자료를 띄우고 학생들의 활동을<br>한 화면에서 진행하세요.</p>
        <label for="pw">교사용 비밀번호</label>
        <input class="input" id="pw" type="password" autocomplete="current-password" placeholder="비밀번호 입력" required>
        <div id="authError" class="msg" role="alert" hidden></div>
        <button class="btn block" id="in">수업 준비하기 ${icon("next")}</button>
      </form>
    </section>`;
  message("authError",problem);
  $("auth").onsubmit = async e => {
    e.preventDefault();
    if ($("in").disabled) return;
    $("in").disabled = true;
    pass = $("pw").value.trim();
    const out = await api("auth");
    if (!out.ok) {
      $("in").disabled = false; $("pw").select();
      return message("authError",errorText(out));
    }
    sset(PKEY,pass); enter();
  };
}

function setup(problem="") {
  clearRoom();
  history.replaceState(null, "", location.pathname);
  const pick = (s,i) => `<label class="sample">${bottleSvg(i+1,"")}
    <span>${i+1}번 병</span>
    <select class="input" id="s${i}">${SCENTS.map(name => `<option ${name===s?"selected":""}>${name}</option>`).join("")}</select></label>`;
  app.innerHTML = `
    <header class="studio-head">${logo}<button class="plain" id="logout">로그아웃</button></header>
    <section class="prepare">
      <div class="row between wrapx"><h1>수업 준비</h1>
        <div class="row wrapx"><a href="guide.html" target="_blank" rel="noopener" class="plain">10분 도입 진행안 ↗</a>
        <a href="ppt.html?preview=1" class="plain">슬라이드 미리 보기 ${icon("next")}</a></div></div>
      <form class="reopen" id="previous">
        <label for="old">기존 수업 이어하기</label>
        <input class="input" id="old" inputmode="numeric" autocomplete="off" placeholder="수업 코드 4자리" maxlength="4" pattern="[0-9]{4}" value="${esc(sget(CKEY))}" required>
        <button class="btn line" id="op">불러오기</button>
      </form>
      <p class="msg" id="oldError" role="alert" hidden></p>
      <form id="new" class="surface">
        <div class="row between wrapx"><h2>새 수업 만들기</h2>
          <button id="conceal" type="button" class="plain">향료 이름 가리기</button></div>
        <p class="intro">실제 병에 붙인 번호에 맞춰 향료를 고르세요. 정답을 공개하기 전까지 학생에게는 번호만 보여요.</p>
        <div class="samples">${DEFAULT_PICK.map(pick).join("")}</div>
        <label for="teams">모둠 이름 <span class="note">쉼표로 구분해 주세요. 최대 8모둠까지 만들 수 있어요.</span></label>
        <input class="input" id="teams" value="${DEFAULT_TEAMS}" required>
        <p class="msg" id="mkError" role="alert" hidden></p>
        <div class="bottom-row"><span>수업을 만들면 학생용 QR과 수업 코드가 생겨요.</span>
          <button class="btn" id="mk">수업 만들기 ${icon("next")}</button></div>
      </form>
    </section>`;
  message("oldError",problem);
  $("logout").onclick = logOut;
  $("conceal").onclick = e => {
    const hidden = document.querySelector(".samples").classList.toggle("concealed");
    e.currentTarget.textContent = hidden ? "향료 이름 보기" : "향료 이름 가리기";
  };
  const busy = v => { $("mk").disabled = $("op").disabled = v; };
  $("new").onsubmit = async e => {
    e.preventDefault();
    if ($("mk").disabled) return;
    const scents = DEFAULT_PICK.map((_,i) => $("s"+i).value);
    const teams = $("teams").value.split(/[,，]/).map(t=>t.trim()).filter(Boolean);
    if (new Set(scents).size !== 5) return message("mkError", ERR.BAD_SCENTS);
    if (!teams.length || teams.length>8 || new Set(teams).size!==teams.length || teams.some(t=>t.length>12)) return message("mkError",ERR.BAD_TEAMS);
    busy(true);
    const version = roomVersion;
    const out = await api("create",{scents,teams});
    if (version!==roomVersion) return;
    if (out.error) {busy(false); return message("mkError",errorText(out));}
    $("old").value = out.code;
    sset(CKEY,String(out.code)); sset("smell_teacher_page","1");
    const err = await openRoom(out.code,"slides",1);
    if (err && version===roomVersion) {busy(false); message("mkError", "수업 코드 " + out.code + " · " + err + " 위에서 불러오기를 눌러 주세요.");}
  };
  $("previous").onsubmit = async e => {
    e.preventDefault();
    if ($("op").disabled) return;
    busy(true);
    const c = $("old").value.trim();
    const err = await openRoom(c,"join", c===sget(CKEY) ? Number(sget("smell_teacher_page")) || 1 : 1);
    if (err && $("op")) {busy(false); message("oldError",err);}
  };
}

async function enter() {
  const params = new URLSearchParams(location.search);
  const desired = params.get("tab");
  if (desired && sget(CKEY)) {
    const err = await openRoom(sget(CKEY),desired, Number(params.get("s")) || Number(sget("smell_teacher_page")) || 1);
    if (err) setup(err);
  } else setup();
}
async function openRoom(c, view, startPage) {
  const version = roomVersion;
  const out = await api("board",{code:String(c),light:true});
  if (version!==roomVersion) return;
  if (out.error) return errorText(out);
  clearRoom();
  code = String(c); sset(CKEY,code);
  board = out; tab = ""; page = Math.max(1, Math.min(20, Math.round(startPage)));
  if (board.gameEnded) window.pauseLessonTimer();
  sset("smell_teacher_page", String(page));
  scentNo = 1; coach = {}; coachBusy = practiceBusy = revealing = changingPhase = false;
  practiceDraft = practiceMsg = notesMsg = ""; tries = [];
  if (view === "practice") practiceDraft = sget("smell_practice_" + code).slice(0,200);
  sset("smell_practice_" + code, "");
  mount();
  showTab(view);
  schedule();
}
function schedule() {
  clearTimeout(pollId);
  pollId = setTimeout(async () => {
    const version = roomVersion;
    if (!document.hidden && tab!=="settings") await refresh();
    if (version === roomVersion && board) schedule();
  },5000);
}
let requestNo=0;
async function refresh(detailed=false) {
  const version = roomVersion, n = ++requestNo;
  const out = await api("board",{light: !detailed});
  if (version!==roomVersion || n!==requestNo) return;
  if (out.error==="BAD_PASS") return logOut();
  message("sync",out.error ? errorText(out) + " 마지막으로 받은 기록을 표시하고 있어요." : "");
  if (out.error) return;
  const phaseChanged = board.gameEnded!==out.gameEnded || board.tarotOpen!==out.tarotOpen;
  const changed = board.attemptCount!==out.attemptCount || board.playerCount!==out.playerCount || board.revealed!==out.revealed;
  board = {...board,...out};
  if (phaseChanged && board.gameEnded) window.pauseLessonTimer();
  updateHeader();
  if ((phaseChanged && $("phaseControls")) || (changed && ["notes","rank"].includes(tab)) || (detailed && tab==="settings")) paint();
  else if (tab==="join") paintProgress();
}
function mount(){
  document.body.classList.add("in-room");
  app.innerHTML = `
    <header class="room-head">
      <div class="room-line">
        <button id="openQR" class="join-code" aria-label="학생 입장 QR 보기">${icon("qr")}<span>수업 코드</span> <b>${esc(code)}</b></button>
        <div class="row" id="stats">${icon("users")}<span id="counts"></span><b data-clock-badge hidden></b></div>
        <div class="row controls">
          <button id="rv" class="plain"></button>
          <button id="expand" class="square" title="전체 화면" aria-label="전체 화면">${icon("full")}</button>
          <button id="options" class="square" title="수업 메뉴" aria-label="수업 메뉴" aria-expanded="false">${icon("more")}</button>
        </div>
        <div class="dropmenu" id="menu" hidden>
          <button id="costs">AI 비용 설정</button>
          <button id="nw">다른 수업 열기</button>
          <button id="logout">로그아웃</button>
        </div>
      </div>
      <nav aria-label="수업 진행">${TABS.map(([k,t],i)=>`<button type="button" class="room-tab" data-tab="${k}"><span>${i+1}</span>${t}</button>`).join("")}</nav>
    </header>
    <p id="sync" class="msg" role="status" hidden></p>
    <p id="warning" class="msg" role="status" hidden></p>
    <section id="deck"><iframe id="slides" src="ppt.html?embed=1&s=${page}" title="조향사 수업 슬라이드" allow="fullscreen; autoplay; encrypted-media; picture-in-picture"></iframe></section>
    <section id="pane" hidden></section>`;
  document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>showTab(b.dataset.tab));
  $("openQR").onclick = () => showTab("join");
  $("rv").onclick = toggleReveal;
  $("expand").onclick = full;
  $("options").onclick = () => menu($("menu").hidden);
  $("costs").onclick = () => showTab("settings");
  $("nw").onclick = () => setup();
  $("logout").onclick = logOut;
  updateHeader();
}
function menu(open) {
  if (!$("menu")) return;
  $("menu").hidden = !open;
  $("options").setAttribute("aria-expanded",String(open));
}
document.addEventListener("click",e=>{ if (!e.target.closest("#options,#menu")) menu(false); });
document.addEventListener("keydown",e=>{
  if (e.key==="Escape") menu(false);
  if (!board || tab!=="slides" || $("confirm").open || !$("menu").hidden || e.target.closest("input,textarea,select")) return;
  if (["ArrowLeft","ArrowRight","PageUp","PageDown"].includes(e.key)) {
    e.preventDefault();
    $("slides").contentWindow.dispatchEvent(new KeyboardEvent("keydown",{key:e.key}));
  }
});
function sendDeck(message) {
  $("slides")?.contentWindow?.postMessage(message,location.origin);
}
window.addEventListener("message", e=>{
  if (!board || e.origin!==location.origin || e.source!==$("slides")?.contentWindow) return;
  const d=e.data || {};
  if (d.type==="lesson-page" && Number.isInteger(d.page) && d.page>0 && d.page<=20) {
    page=d.page; sset("smell_teacher_page",String(page));
  }
  if (d.type==="lesson-tab" && TABS.some(([key])=>key===d.tab)) {
    if (d.tab==="practice" && typeof d.description==="string" && d.description && !practiceBusy) {
      practiceDraft = d.description.slice(0,200);
      practiceMsg = "";
    }
    showTab(d.tab);
  }
  if (d.type==="lesson-full") full();
});
function full(){
  if (document.fullscreenElement) document.exitFullscreen().catch(()=>{});
  else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(()=>message("sync","브라우저의 전체 화면 기능을 이용해 주세요."));
  else message("sync","브라우저의 전체 화면 기능을 이용해 주세요.");
}
function updateHeader(){
  $("counts").textContent = `참여 ${board.playerCount}명 · 설명 ${board.attemptCount}개`;
  $("stats").classList.toggle("ended", !!board.gameEnded);
  $("rv").textContent = board.revealed ? "정답 가리기" : "정답 공개";
  $("rv").classList.toggle("live",!!board.revealed);
  $("rv").disabled = revealing || changingPhase;
  document.querySelectorAll("[data-phase]").forEach(b=>b.disabled = revealing || changingPhase);
  message("warning", board.aiReady || tab==="slides" ? "" : tab==="settings" ? "AI 연결을 위해 서비스 설정에서 ANTHROPIC_API_KEY를 확인해 주세요." : ERR.NO_KEY);
  window.renderLessonTimer();
}
async function toggleReveal(){
  if (revealing || changingPhase) return;
  const next = !board.revealed;
  const version = roomVersion;
  if (next && !await ask("정답을 공개할까요?", board.gameEnded
    ? "학생 화면에 다섯 병의 향료 이름이 표시돼요. 게임은 종료된 상태로 유지돼요."
    : "학생 화면에 다섯 병의 향료 이름이 표시돼요. 정답을 가릴 때까지 새 도전이 멈춰요.", "공개하기")) return;
  if (version!==roomVersion) return;
  revealing=true; updateHeader();
  const out=await api("reveal",{revealed:next});
  if (version!==roomVersion) return;
  revealing=false;
  if (out.error) {updateHeader(); return message("sync",errorText(out));}
  // Supersede an older in-flight board request before updating the teacher view.
  requestNo++;
  board.revealed = next; updateHeader();
  if (next || tab==="notes") showTab("notes");
  await refresh();
}
function phaseControls() {
  const control = (phase, text, style="") =>
    `<button class="btn ${style}" data-phase="${phase}" ${changingPhase || revealing ? "disabled" : ""}>${text}</button>`;
  const actions = !board.gameEnded ? control("ended","게임 종료","line")
    : control("game","게임 재개","line") + (board.tarotOpen ? control("ended","타로 닫기") : control("tarot","타로 열기"));
  return `<div id="phaseControls" role="group" aria-label="학생 활동 관리">${actions}</div>`;
}
async function changePhase(phase) {
  if (changingPhase || revealing) return;
  const version = roomVersion;
  const {gameEnded, tarotOpen} = board;
  if (phase==="ended" && !gameEnded && !await ask("향 맞히기 게임을 종료할까요?",
    "우리 반의 새 도전을 멈추고 점수와 기록은 그대로 남겨요. 다음 활동은 따로 열 수 있어요.", "게임 종료")) return;
  if (tarotOpen && !await ask(phase==="game" ? "향 맞히기 게임을 재개할까요?" : "타로 활동을 닫을까요?",
    "활동 중인 학생도 타로 화면에서 나와요.", phase==="game" ? "게임 재개" : "타로 닫기")) return;
  if (version!==roomVersion || gameEnded!==board.gameEnded || tarotOpen!==board.tarotOpen) return;
  changingPhase=true;
  updateHeader();
  const out=await api("phase",{phase});
  if (version!==roomVersion) return;
  changingPhase=false;
  if (out.error) {updateHeader(); return message("sync",errorText(out));}
  requestNo++;
  board.gameEnded=out.gameEnded;
  board.tarotOpen=out.tarotOpen;
  if (board.gameEnded) window.pauseLessonTimer();
  else board.revealed=false;
  if ($("phaseControls")) paint();
  updateHeader();
  await refresh();
}
function showTab(view, jump) {
  if (!TABS.some(([k])=>k===view) && view!=="settings") view = "slides";
  if ($("ptext")) practiceDraft = $("ptext").value;
  tab = view; menu(false);
  history.replaceState(null,"",location.pathname+"?tab="+tab);
  document.querySelectorAll("[data-tab]").forEach(b=>{
    if (b.dataset.tab===tab) b.setAttribute("aria-current","page");
    else b.removeAttribute("aria-current");
  });
  $("deck").hidden = tab!=="slides"; $("pane").hidden = tab==="slides";
  if (tab==="slides") {
    $("pane").replaceChildren();
    if (jump) sendDeck({type:"lesson-go",page:jump});
    $("slides").focus();
  } else {
    sendDeck({type:"lesson-pause"});
    paint();
    if (tab==="settings") refresh(true);
  }
  window.scrollTo(0,0); updateHeader();
}
function heading(title, subtitle, next, label) {
  const manage = ["join","notes","rank"].includes(tab);
  if (manage && board.gameEnded) subtitle = board.tarotOpen
    ? "타로를 열었어요. 학생 화면에서 ‘마음의 향기 타로’를 눌러 주세요."
    : "게임이 끝났어요. ‘타로 열기’를 누르면 학생 화면에 입장 버튼이 나타나요.";
  return `<div class="pane-head"><div><h1>${title}</h1><p class="intro" role="status">${subtitle}</p></div>
    <div class="pane-actions">${manage ? phaseControls() : ""}
      ${next ? `<button class="btn line" id="stageNext" data-next="${next}">${label} ${icon("next")}</button>` : ""}
    </div></div>`;
}

function join() {
  return heading("학생 활동","QR을 찍고 모둠과 별명을 입력하세요. 시향지와 같은 번호의 병을 고르면 됩니다.","notes","설명 비교") + `
    <div class="work-grid join-grid">
      <section class="surface access">
        <div id="qr" aria-label="학생 입장 QR 코드"></div>
        <div class="access-code">
          <h2>수업 코드</h2><strong>${esc(code)}</strong>
          <p>${esc(location.host)}/game.html</p>
          <button class="plain" id="copy">${icon("copy")} 입장 링크 복사</button>
          <input readonly hidden class="input" id="address" aria-label="학생 입장 주소">
        </div>
      </section>
      <section class="surface timing">${board.gameEnded
        ? `<h2>${board.tarotOpen ? "마음의 향기 타로 입장 중" : "향 맞히기 게임 종료"}</h2>`
        : '<h2>남은 시간</h2><div data-lesson-timer></div>'}</section>
    </div>
    <div class="row between wrapx track-title"><h2>우리 반 진행 상황</h2>
      <button class="plain" id="checkNames" aria-expanded="false">참여 학생 보기</button></div>
    <div id="names" hidden></div>
    <div id="progress"></div>`;
}
function paintProgress() {
  if (!$("progress")) return;
  const snapshot = JSON.stringify([code, board.playerCount,board.attemptCount,board.revealed]);
  if ($("progress").dataset.snapshot===snapshot) return;
  $("progress").dataset.snapshot=snapshot;
  const list = board.participants || [];
  $("names").innerHTML = board.teams.map(team => {
    const group = list.filter(p=>p.team===team);
    return `<div class="roster"><b>${esc(team)} · ${group.length}명</b><span>${group.map(p=>`${esc(p.nickname)} (${p.completed}/5)`).join("　") || "입장 대기 중"}</span></div>`;
  }).join("");
  $("progress").innerHTML = board.scents.map(s=>{
    const count = new Set([...s.hits,...s.misses].map(x=>x.nickname)).size;
    return `<button class="progress-item" data-index="${s.no}">
      <b>${s.no}번${board.revealed?" "+esc(s.name):" 향"}</b>
      <div class="track"><div style="width:${Math.min(100,100*count/(board.playerCount||1))}%"></div></div>
      <span>도전 ${count}명 · 성공 ${s.hits.length}명</span>
    </button>`;
  }).join("");
  document.querySelectorAll("[data-index]").forEach(b=>b.onclick=()=>{scentNo=+b.dataset.index;showTab("notes");});
}
function bindJoin() {
  const url = new URL("game.html", location.href); url.searchParams.set("code",code);
  try {
    new QRCode($("qr"),{text:url.href, width:320, height:320, correctLevel:QRCode.CorrectLevel.M});
    $("qr").removeAttribute("title");
  } catch { $("qr").textContent="주소와 수업 코드로 입장하세요."; }
  $("copy").onclick = async e=>{
    const b = e.currentTarget;
    try {
      await navigator.clipboard.writeText(url.href);
      b.textContent="링크를 복사했어요";
      setTimeout(()=>{b.innerHTML=icon("copy")+" 입장 링크 복사";},2000);
    } catch {
      if (!$("address")) return;
      $("address").hidden = false; $("address").value = url.href; $("address").select();
    }
  };
  $("checkNames").onclick = e=>{
    $("names").hidden = !$("names").hidden;
    e.currentTarget.setAttribute("aria-expanded",String(!$("names").hidden));
    e.currentTarget.textContent = $("names").hidden ? "참여 학생 보기" : "명단 접기";
  };
  paintProgress();
  window.renderLessonTimer();
}
function practice() {
  return heading("함께 연습","연습용 향을 맡고 떠오르는 말을 모아 보세요. 연습 결과는 점수에 들어가지 않아요.","join","학생 활동 열기") + `
    <div class="work-grid">
      <form class="surface lab" id="trial">
        <label for="ptext">이 향을 어떻게 설명할까요?</label>
        <p>향료 이름은 빼고 닮은 것, 느낌, 세기를 적어 보세요.</p>
        <textarea class="input" id="ptext" maxlength="200" placeholder="우리 반이 떠올린 표현을 적어 보세요." ${practiceBusy?"disabled":""}>${esc(practiceDraft)}</textarea>
        <div class="row wrapx examples"><span>예시 넣기</span>
          <button type="button" data-example="정말 달콤한 냄새가 나요." ${practiceBusy?"disabled":""}>문장 A</button>
          <button type="button" data-example="갓 구운 쿠키처럼 달콤한 냄새가 은은하게 나요." ${practiceBusy?"disabled":""}>문장 B</button>
        </div>
        <p class="msg" role="alert" ${practiceMsg?"":"hidden"}>${esc(practiceMsg)}</p>
        <button class="btn block" id="psend" ${practiceBusy?"disabled":""}>${practiceBusy?"AI가 읽고 있어요…":"AI에게 보내기"}</button>
      </form>
      <section class="surface trials">
        <div class="row between"><h2>AI가 고른 향</h2>${tries.length?`<button class="plain" id="pclear" ${practiceBusy?"disabled":""}>기록 지우기</button>`:""}</div>
        ${tries.map(t=>`<article><p>“${esc(t.description)}”</p>
          <strong>${esc(t.guess || "고르지 못했어요")}</strong><p>${esc(t.reason)}</p>
          ${t.ask?`<p class="prompt">${esc(t.ask)}</p>`:""}</article>`).join("") ||
          '<div class="empty"><p>같은 향을 두 가지로 설명해 보세요.<br>AI가 어떤 단어에 주목했을까요?</p></div>'}
      </section>
    </div>`;
}
function bindPractice() {
  const el = $("ptext");
  el.oninput=()=>practiceDraft=el.value;
  document.querySelectorAll("[data-example]").forEach(b=>b.onclick=()=>{
    el.value=practiceDraft=b.dataset.example; el.focus();
  });
  $("trial").onsubmit = async e=>{
    e.preventDefault();
    if (practiceBusy) return;
    practiceDraft=el.value;
    const description = practiceDraft.trim();
    if (description.length<4) {practiceMsg=ERR.TOO_SHORT; paint(); $("ptext").focus(); return;}
    const version=roomVersion;
    practiceBusy=true; practiceMsg=""; paint();
    const out=await api("practice",{description});
    if (version!==roomVersion) return;
    practiceBusy=false;
    if (out.error==="BANNED") practiceMsg=`‘${out.word}’ 대신 닮은 것에 빗대어 설명해 주세요.`;
    else if (out.error) practiceMsg=errorText(out);
    else { tries.unshift(out); practiceDraft=""; }
    if (tab==="practice") paint();
  };
  if ($("pclear")) $("pclear").onclick=()=>{tries=[];practiceMsg="";paint();};
}
function notes() {
  const sc = board.scents.find(s=>s.no===scentNo);
  const count = sc.hits.length + sc.misses.length;
  function item(r) {
    const reason = board.revealed ? r.ai_reason : (r.ai_reason||"").split(sc.name).join("이 향");
    return `<article class="response">
      <p>“${esc(r.description)}”</p>
      <div>${!r.correct?`<b>AI의 추측 · ${esc(r.ai_guess||"모름")}</b> `:""}${esc(reason)}</div>
      <small>${esc(r.nickname)} · ${esc(r.team)} 모둠 · ${r.attempt_no}번째 도전</small></article>`;
  }
  const column = (title,rows,accent) => `<section class="surface ${accent}"><h2>${title} <span>${rows.length}개</span></h2>
    ${rows.map(item).join("") || '<div class="empty">아직 이곳에 모인 설명이 없어요.</div>'}</section>`;
  return heading("설명 비교",board.revealed?"정답 공개 중입니다. 다시 가리면 학생이 도전을 이어갈 수 있어요.":"어떤 표현이 AI가 향을 맞히는 데 도움이 됐을까요?","rank","점수판 보기")+`
    <div class="choose">${board.scents.map(s=>`<button class="choose-no" data-scent="${s.no}" aria-pressed="${s.no===scentNo}">
      <b>${s.no}번${board.revealed ? " "+esc(s.name) : " 향"}</b> <span>${s.hits.length+s.misses.length}개</span></button>`).join("")}</div>
    <div class="row between wrapx coachbar"><span>${count<3?`설명이 ${3-count}개 더 모이면 AI로 정리할 수 있어요.`:`전체 설명 ${count}개`}</span>
      <button class="btn small" id="coachBtn" ${coachBusy||count<3?"disabled":""}>${coachBusy?"정리하고 있어요…":"AI로 공통점 정리"}</button></div>
    ${notesMsg?`<p class="msg" role="alert">${esc(notesMsg)}</p>`:""}
    ${coach[scentNo]?`<div class="coach">${esc(coach[scentNo])}</div>`:""}
    <div class="work-grid notes">${column("AI가 맞힌 설명",sc.hits,"hits")}${column("AI가 놓친 설명",sc.misses,"misses")}</div>`;
}
function bindNotes() {
  document.querySelectorAll("[data-scent]").forEach(b=>b.onclick=()=>{ scentNo=+b.dataset.scent; notesMsg=""; paint(); });
  $("coachBtn").onclick=async()=>{
    if (coachBusy) return;
    const version=roomVersion, no=scentNo;
    coachBusy=true; notesMsg=""; paint();
    const out=await api("coach",{scent_no:no});
    if (version!==roomVersion) return;
    coachBusy=false;
    if (out.coach) coach[no]=out.coach;
    if (out.error && scentNo===no) notesMsg=errorText(out);
    if (tab==="notes") paint();
  };
}
function rank(){
  const row = (i,name,sub,score) => `<div class="rank"><div class="n">${i+1}</div><div><div class="nm">${esc(name)}</div><p class="note">${esc(sub)}</p></div><div class="pt">${score}점</div></div>`;
  return heading("점수판","첫 번째에 맞히면 3점, 두 번째는 2점, 세 번째는 1점이에요. 모두 맞히면 최대 15점이에요.","finish","마무리 슬라이드") + `
    <div class="work-grid leaderboard">
      <section class="surface"><h2>개인 순위 <span>상위 5명</span></h2>
        ${board.top.map((p,i)=>row(i,p.nickname,`${p.team} 모둠 · ${p.solved}개 성공`,p.score)).join("")||'<p class="empty">첫 점수가 나오면 표시돼요.</p>'}</section>
      <section class="surface"><h2>모둠 순위 <span>1인당 평균</span></h2>
        ${board.teamScores.map((t,i)=>row(i,t.team,`${t.members}명 참여 · 합계 ${t.total}점`,t.average)).join("")}</section>
    </div>`;
}
function rate() { let r = 1450; try { r = Number(localStorage.getItem(RKEY)) || 1450; } catch (e) {} return r; }
function won(usd) {
  const w = usd * rate();
  return w < 1 ? (w === 0 ? "0원" : "1원 미만") : num(Math.round(w)) + "원";
}
function settings() {
  const u = board.usage;
  const box = (title, x, note) => `
    <div class="sheet">
      <p class="note">${title}</p>
      <div class="points" style="margin-top:8px">${won(x.usd)}</div>
      <p class="note" style="margin-top:10px">AI 호출 ${num(x.calls)}회, $${x.usd.toFixed(4)}</p>
      <p class="note">읽은 글 ${num(x.in_tokens)}, 쓴 글 ${num(x.out_tokens)} 토큰</p>
      ${note ? `<p class="note" style="margin-top:6px">${note}</p>` : ""}
    </div>`;
  const per = u && u.room.calls ? `한 번 호출에 평균 ${won(u.room.usd / u.room.calls)}` : "";
  return `
    <div class="stack">
      <div><h2 style="font-size:24px">AI 비용 확인</h2>
        <p class="lead">기록된 사용량으로 계산한 예상 금액입니다. 실제 청구액은 Anthropic 콘솔에서 확인하세요.</p></div>
      ${u ? `<div class="cols three">
        ${box("이번 수업 (" + esc(code) + ")", u.room, per)}
        ${box("이번 달", u.month)}
        ${box("전체 누적", u.total)}
      </div>` : `<div class="msg">사용량을 불러오지 못했습니다.</div>`}
      <div class="sheet stack">
        <div class="row between wrapx"><div><p class="note">사용 중인 AI 모델</p><div style="font-weight:600;font-size:18px">${esc(board.model || "")}</div></div>
          <p class="note">요금 기준: 100만 토큰당 읽기 $${board.price ? board.price.input : ""}, 쓰기 $${board.price ? board.price.output : ""}</p></div>
        <div class="row wrapx">
          <label class="f" for="rate" style="margin:0">환율 (1달러당 원)</label>
          <input class="input" id="rate" inputmode="numeric" style="max-width:140px" value="${rate()}">
          <button class="btn line small" id="rateSave">적용</button>
          <button class="btn line small" id="useRefresh">새로 고침</button>
        </div>
        <p class="note">토큰은 AI가 글을 세는 단위입니다. 한글 한 글자가 대략 1~2토큰입니다.</p>
      </div>
    </div>`;
}

function bindSettings() {
  $("rateSave").onclick = ()=>{
    const value=Number($("rate").value.replace(/[^0-9.]/g,""));
    if(value>0) { try {localStorage.setItem(RKEY,String(value));} catch {} }
    paint();
  };
  $("useRefresh").onclick=()=>refresh(true);
}
function paint(){
  const pane=$("pane");
  const render={practice,join,notes,rank,settings}[tab];
  if(!render) return;
  pane.innerHTML=render();
  pane.querySelectorAll("[data-phase]").forEach(b=>b.onclick=()=>changePhase(b.dataset.phase));
  if ($("stageNext")) $("stageNext").onclick=e=>{
    const next=e.currentTarget.dataset.next;
    if(next==="finish") showTab("slides",16);
    else showTab(next);
  };
  ({practice:bindPractice,join:bindJoin,notes:bindNotes,settings:bindSettings})[tab]?.();
}
(async function start(){
  if(!pass) return gate();
  const out=await api("auth");
  if(!out.ok) return gate(errorText(out));
  enter();
})();
