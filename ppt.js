(() => {
  const byId = id => document.getElementById(id);
  const stage = byId("stage");
  const viewport = byId("stagewrap");
  const slides = [...stage.querySelectorAll(".sl")];
  const outline = byId("outline");
  const query = new URLSearchParams(location.search);
  const embedded = query.get("embed") === "1" && window.parent !== window;
  const preview = !embedded && query.get("preview") === "1";
  const read = key => { try { return sessionStorage.getItem(key) || ""; } catch { return ""; } };
  const store = (key, value) => { try { sessionStorage.setItem(key, value); } catch {} };
  const pad = n => String(n).padStart(2, "0");
  const tellTeacher = message => { if (embedded) parent.postMessage(message, location.origin); };
  const normalize = n => Number.isInteger(+n) ? Math.max(1, Math.min(slides.length, +n)) : 1;
  let requested = normalize(location.hash.slice(1) || query.get("s") || 1);
  let page = 0, step = 0, progressive = query.get("all") !== "1" && read("smell_teacher_progressive") === "1";
  let videoIndex = 0;

  const cueSheet = byId("cueSheet");
  const stamp = seconds => pad(Math.floor(seconds / 60)) + ":" + pad(seconds % 60);
  let elapsed = 0;
  const ranges = {};
  for (const [id, entry] of Object.entries(LESSON_PLAN)) {
    ranges[id] = stamp(elapsed) + " – " + stamp(elapsed + entry.seconds);
    elapsed += entry.seconds;
  }

  function fit() {
    if (!viewport.clientWidth || !viewport.clientHeight) return;
    stage.classList.toggle("vertical", viewport.clientWidth / viewport.clientHeight < 1.04);
    const scale = Math.min(viewport.clientWidth / stage.offsetWidth, viewport.clientHeight / stage.offsetHeight);
    if (scale) stage.style.transform = "scale(" + scale + ")";
  }
  new ResizeObserver(fit).observe(viewport);
  window.addEventListener("resize", fit);

  slides.forEach((slide, index) => {
    const n = index + 1;
    const section = n < 9 ? "직업 알아보기" : n < 16 ? "조향사 체험" : n < 19 ? "돌아보기" : n === 19 ? "다음 시간" : "마무리";
    const header = document.createElement("header");
    header.className = "head";
    header.innerHTML = '<div class="studio-brand"><span class="studio-logo">MOAKIT</span><span>' + section + '</span></div><span class="page-id">' + pad(n) + '</span>';
    if (preview) header.querySelector(".page-id").prepend("미리 보기  ·  ");
    slide.prepend(header);
    const button = document.createElement("button");
    button.innerHTML = "<span>" + pad(n) + "</span>";
    button.append(slide.dataset.title);
    button.onclick = () => { outline.close(); show(n); };
    if (LESSON_PLAN[n]) {
      const time = document.createElement("small");
      time.textContent = stamp(LESSON_PLAN[n].seconds);
      button.append(time);
    }
    byId("jump").append(button);
  });

  function paintStep(position) {
    const pieces = slides[page - 1].querySelectorAll(".f");
    step = progressive ? Math.max(0, Math.min(pieces.length, position)) : pieces.length;
    pieces.forEach((el, index) => {
      el.classList.toggle("on", index < step);
      el.inert = index >= step;
    });
    const unfinished = step < pieces.length;
    byId("prev").disabled = page === 1 && !step;
    byId("next").disabled = page === slides.length && !unfinished;
    const label = unfinished ? "더 보기" : "다음";
    byId("next").querySelector("span").textContent = label;
    byId("next").setAttribute("aria-label", label);
    byId("mode").setAttribute("aria-pressed", String(progressive));
    byId("pg").textContent = page + " / " + slides.length;
    const fraction = (step + 1) / (pieces.length + 1);
    byId("bar").firstElementChild.style.width = ((page - 1 + fraction) * 100 / slides.length) + "%";
  }
  function show(n, position = 0) {
    n = normalize(n);
    if (page === 4 && n !== 4) stopVideo();
    if (page === 9 && n !== 9) pausePair();
    if (cueSheet.open) cueSheet.close();
    page = n;
    byId("cue").hidden = !LESSON_PLAN[n];
    if (LESSON_PLAN[n]) {
      byId("cue").title = ranges[n] + " 교사 대본";
      byId("cue").querySelector("span").textContent = "교사 대본 " + stamp(LESSON_PLAN[n].seconds);
    }
    slides.forEach((slide, index) => {
      slide.classList.toggle("on", index + 1 === n);
      byId("jump").children[index].setAttribute("aria-current", String(index + 1 === n));
    });
    if (page === 14) prepareJoin();
    paintStep(position);
    if (location.hash !== "#" + n) {
      try { history.replaceState(null, "", "#" + n); } catch {}
    }
    if (!preview) store("smell_teacher_page", String(n));
    tellTeacher({ type:"lesson-page", page:n });
    fit();
  }
  function next() {
    if (!page || byId("next").disabled) return;
    if (step < slides[page - 1].querySelectorAll(".f").length) paintStep(step + 1);
    else show(page + (slides[page]?.hasAttribute("data-extra") ? 2 : 1));
  }
  function prev() {
    if (!page || byId("prev").disabled) return;
    if (progressive && step > 0) paintStep(step - 1);
    else show(page - (slides[page - 2]?.hasAttribute("data-extra") ? 2 : 1), Infinity);
  }
  function full() {
    if (embedded) return tellTeacher({ type:"lesson-full" });
    const request = document.fullscreenElement ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.();
    request?.catch(() => { byId("full").title = "브라우저에서 전체 화면을 허용해 주세요."; });
  }
  function pause() {
    if (cueSheet.open) cueSheet.close();
    pausePair();
    if (outline.open) outline.close();
    stopVideo();
  }

  // The parent can select a page before login completes, or while the iframe is hidden.
  window.addEventListener("message", event => {
    if (!embedded || event.source !== parent || event.origin !== location.origin) return;
    const message = event.data || {};
    if (message.type === "lesson-pause") return pause();
    if (message.type === "lesson-go") {
      requested = normalize(message.page);
      if (outline.open) outline.close();
      if (page && page !== requested) show(requested);
      else fit();
    }
  });
  window.addEventListener("hashchange", () => {
    if (page && normalize(location.hash.slice(1)) !== page) show(location.hash.slice(1));
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) stopVideo(); });
  window.addEventListener("keydown", event => {
    if (!page || outline.open || cueSheet.open || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    if (event.target.closest?.("input,textarea,select")) return;
    if ([" ", "Enter"].includes(event.key) && event.target.closest?.("button,a")) return;
    if (["ArrowRight","PageDown"," ","Enter"].includes(event.key)) next();
    else if (["ArrowLeft","PageUp","Backspace"].includes(event.key)) prev();
    else if (event.key.toLowerCase() === "f") full();
    else if (event.key === "Home") show(1);
    else if (event.key === "End") show(slides.length);
    else return;
    event.preventDefault();
  });
  byId("menu").onclick = () => {
    outline.showModal();
    const current = byId("jump").children[page - 1];
    current.focus({ preventScroll:true });
    current.scrollIntoView({ block:"nearest" });
  };
  byId("closeMenu").onclick = () => outline.close();
  outline.onclick = event => {
    const rect = outline.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientY < rect.top ||
        event.clientX > rect.right || event.clientY > rect.bottom) outline.close();
  };
  byId("mode").onclick = () => {
    progressive = !progressive;
    store("smell_teacher_progressive", progressive ? "1" : "0");
    paintStep(0);
  };
  byId("next").onclick = next;
  byId("prev").onclick = prev;
  byId("full").onclick = full;
  byId("backTeacher").hidden = embedded;
  byId("backTeacher").onclick = () => location.assign("teacher.html");
  stage.addEventListener("click", event => {
    if (event.target.closest("a,button,iframe,.video,.join-layout,.draft,.pair,textarea,input,label") || document.activeElement === byId("sentence")) return;
    next();
  });
  stage.querySelectorAll("[data-tab]").forEach(button => {
    if (preview) {
      if (button.dataset.tab === "rank") button.hidden = true;
      button.textContent = "수업 준비로 돌아가기";
      button.onclick = () => location.assign("teacher.html");
      return;
    }
    button.onclick = () => {
      const tab = button.dataset.tab;
      pause();
      const description = tab === "practice" ? byId("sentence").value.trim() : "";
      if (embedded) tellTeacher({type:"lesson-tab", tab, description});
      else {
        if (tab === "practice" && read("smell_teacher_code")) store("smell_practice_" + read("smell_teacher_code"), description);
        location.assign("teacher.html?tab=" + encodeURIComponent(tab) + "&s=" + page);
      }
    };
  });

  // Whiteboard buttons allow the teacher to test examples without leaving the page.
  function pick(group, button, multiple = false) {
    const undo = multiple && button.getAttribute("aria-pressed") === "true";
    group.querySelectorAll("button").forEach(el => {
      if (!multiple || button === el) el.setAttribute("aria-pressed", String(button === el && !undo));
    });
  }
  stage.querySelectorAll(".poll").forEach(group => {
    group.querySelectorAll("button").forEach(button => {
      button.setAttribute("aria-pressed", "false");
      button.onclick = () => {
        pick(group, button, group.id === "morning");
        if (group.id === "school") byId("schoolQuestion").textContent = button.textContent + "에는 지금 어떤 냄새가 나나요?";
      };
    });
  });
  stage.querySelector("[data-reset]").onclick = () => pick(byId("morning"), null);
  stage.querySelectorAll("[data-place]").forEach(button => {
    button.onclick = () => {
      pick(button.parentElement, button);
      byId("place").textContent = button.dataset.place;
      byId("example").textContent = button.dataset.example;
    };
  });
  stage.querySelectorAll("[data-feedback]").forEach(button => {
    button.onclick = () => {
      pick(button.parentElement, button);
      button.closest(".sl").querySelector(".feedback").textContent = button.dataset.feedback;
    };
  });

  byId("videoShortcut").onclick = () => show(4);
  byId("cue").onclick = () => {
    const cue = LESSON_PLAN[page];
    if (!cue) return;
    byId("cueTitle").textContent = cue.title + "  ·  " + ranges[page];
    byId("cueSay").textContent = cue.say;
    byId("cueAction").textContent = cue.action;
    byId("cueBackup").textContent = cue.backup;
    byId("openGuide").href = "guide.html#slide-" + page;
    cueSheet.showModal();
  };
  byId("closeCue").onclick = () => cueSheet.close();

  // The two-minute partner exercise is separate from the main game timer.
  const pairDuration = LESSON_PLAN[9].seconds;
  const turnLabels = ["장소 떠올리기", "첫 번째 설명", "역할 바꾸기", "단서 나누기", "짝 활동 끝"];
  let pairLeft = pairDuration, deadline = 0, interval;
  function pairPaint() {
    if (deadline) {
      pairLeft = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      if (!pairLeft) { clearInterval(interval); deadline = 0; }
    }
    const spent = pairDuration - pairLeft;
    const phase = spent < 20 ? 0 : spent < 60 ? 1 : spent < 100 ? 2 : spent < 120 ? 3 : 4;
    const label = !deadline && !spent ? "짝 활동" : turnLabels[phase];
    if (byId("phase").textContent !== label) byId("phase").textContent = label;
    byId("remaining").textContent = stamp(pairLeft);
    byId("startPair").textContent = deadline ? "멈춤" : !pairLeft ? "다시 시작" : spent ? "계속" : "시작";
    Array.from(byId("turns").children).forEach((el,i) => el.classList.toggle("current", i === phase && !!(deadline || spent)));
  }
  function pausePair() {
    if (deadline) pairPaint();
    clearInterval(interval);
    deadline = 0;
    pairPaint();
  }
  byId("startPair").onclick = () => {
    if (deadline) return pausePair();
    deadline = Date.now() + (pairLeft || pairDuration) * 1000;
    pairPaint();
    interval = setInterval(pairPaint, 250);
  };
  byId("resetPair").onclick = () => { pausePair(); pairLeft = pairDuration; pairPaint(); };

  const sentence = byId("sentence");
  function showLength() {
    const length = sentence.value.trim().length;
    byId("length").textContent = length + "자" + (length < 10 ? " / 10자 이상" : "");
    byId("sample").disabled = !!length;
    byId("clearText").disabled = sentence.value.length === 0;
  }
  byId("sample").onclick = () => {
    sentence.value = "갓 구운 쿠키처럼 고소한 냄새가 은은하게 나요.";
    showLength();
  };
  byId("clearText").onclick = () => { sentence.value = ""; showLength(); sentence.focus(); };
  sentence.oninput = showLength;
  showLength();

  // Creating an iframe is a deliberate action. Merely navigating past the slide loads no video.
  function chooseVideo(index) {
    videoIndex = index;
    const video = CAREER_VIDEOS[index];
    [...byId("videos").children].forEach((button, n) => button.setAttribute("aria-pressed", String(index === n)));
    byId("source").textContent = video.by;
    byId("youtube").href = videoLink(video);
    byId("vbox").innerHTML = '<button class="poster"><span>영상 재생</span></button>';
    byId("vbox").firstElementChild.onclick = event => {
      event.stopPropagation();
      byId("vbox").innerHTML = videoFrame(video).replace("?rel=0", "?rel=0&autoplay=1");
    };
  }
  function stopVideo() {
    if (byId("vbox").querySelector("iframe")) chooseVideo(videoIndex);
  }
  CAREER_VIDEOS.forEach((video, n) => {
    const button = document.createElement("button");
    button.textContent = video.title;
    button.onclick = () => chooseVideo(n);
    byId("videos").append(button);
  });
  chooseVideo(0);

  function prepareJoin() {
    const code = preview ? "" : read("smell_teacher_code");
    const ready = /^\d{4}$/.test(code);
    const qr = byId("qr");
    byId("code").textContent = ready ? code : "—";
    const address = byId("studentAddress");
    if (ready) address.textContent = location.host + "/game.html";
    else address.textContent = "수업을 시작하면 여기에 학생용 주소가 보여요.";
    byId("qrText").textContent = ready ? "QR을 찍고 모둠을 고른 뒤 별명을 입력하세요." : "수업을 만들면 입장 코드가 표시돼요.";
    if (qr.dataset.code === code) return;
    qr.dataset.code = code;
    qr.replaceChildren();
    if (!ready) { qr.textContent = "수업 준비 중"; return; }
    try {
      new QRCode(qr, {text:new URL("game.html?code=" + code, location.href).href,width:272,height:272,correctLevel:QRCode.CorrectLevel.M});
      qr.removeAttribute("title");
    } catch {
      qr.textContent = "아래 주소를 입력하세요.";
      byId("qrText").textContent = "주소로 들어가 수업 코드를 입력하세요.";
    }
  }

  const login = byId("login");
  function requestPass(message) {
    byId("opening").hidden = true;
    login.hidden = false;
    byId("gm").textContent = message;
    byId("gm").hidden = !message;
    byId("gin").disabled = false;
    byId("pw").focus();
  }
  async function start(pass) {
    if (!pass) return requestPass("");
    byId("gin").disabled = true;
    try {
      const response = await fetch("/api/game", {
        method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({action:"auth", pass})
      });
      const result = await response.json();
      if (result.error === "BAD_PASS") return requestPass("비밀번호를 다시 확인해 주세요.");
      if (!response.ok || !result.ok) return requestPass("교사 확인이 어려워요. 잠시 뒤 다시 시도해 주세요.");
    } catch { return requestPass("인터넷 연결을 확인하고 다시 시도해 주세요."); }
    store("smell_teacher_pass", pass);
    byId("pw").value = "";
    byId("gate").hidden = true;
    viewport.hidden = false;
    byId("ctl").hidden = false;
    show(requested);
  }
  login.onsubmit = event => { event.preventDefault(); start(byId("pw").value.trim()); };
  start(read("smell_teacher_pass"));
})();
