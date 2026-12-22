// Run with node --test tests/game.test.js. All requests stay in this test process.
const { test } = require("node:test");
const assert = require("node:assert/strict");

const pass = "test-only";
Object.assign(process.env, {
  TEACHER_PASS: pass, ANTHROPIC_API_KEY: "test",
  SMELL_SUPABASE_URL: "https://db.invalid", SMELL_SUPABASE_KEY: "test", SMELL_DB_SECRET: "test",
});
const handler = require("../api/game");
const ask = require("../api/ask");
const { changePhase } = require("../lib/classroom");
let session = 0;
const scents = ["레몬", "오렌지", "민트", "라벤더", "편백"];
const player = { nickname: "a|b", team: "도서관", token: "test-token" };
const guess = { ...player, scent_no: 1, description: "노란 사탕처럼 시고 상큼해요" };

function classroom(t) {
  const room = { code: "1234", scents, candidates: scents, teams: ["도서관"], revealed: false, created_at: String(++session) };
  const players = [player, { nickname: "a", team: "도서관" }];
  const attempts = [];
  const calls = [];
  const answer = { guess: "레몬", reason: "레몬이 떠올랐어요.", ask: "얼마나 강한가요?" };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url === "https://api.anthropic.com/v1/messages") {
      calls.push("AI");
      if (answer.endWhilePending) await changePhase(room, "ended");
      return Response.json({ content: [{ type: "text", text: JSON.stringify(answer) }] });
    }
    assert.ok(url.startsWith("https://db.invalid/rest/v1/rpc/"));
    const { p_action: action, p_data: data } = JSON.parse(init.body);
    calls.push(action);
    if (action !== "add") assert.ok(url.endsWith("/smell_api"));
    switch (action) {
      case "all": return Response.json({ room, players, attempts });
      case "room": return Response.json(data.code === room.code ? {room} : {error:"no_room"});
      case "state":
        if (data.token !== player.token || data.nickname !== player.nickname) return Response.json({error:"no_player"});
        return Response.json({team: player.team, attempts});
      case "reveal": room.revealed = data.revealed; return Response.json({ ok: true });
      case "add": return Response.json({ ok: true });
      case "attempt": {
        const attempt_no = 1 + attempts.filter(a => a.scent_no === data.scent_no).length;
        attempts.push({ ...data, attempt_no });
        return Response.json({ attempt_no });
      }
      default: throw new Error("Unexpected RPC " + action);
    }
  });
  async function post(action, data = {}) {
    const req = { method: "POST", body: { code: room.code, action, ...data } };
    return handler(req, { status(n) { return { json(body) { assert.equal(n, 200); return body; } }; } });
  }
  return { post, attempts, calls, answer, room };
}

test("teacher authentication and invalid room settings need no database call", async t => {
  const { post, calls } = classroom(t);
  for (const action of ["auth", "board", "reveal", "phase", "practice", "create", "coach"]) {
    assert.equal((await post(action, { pass: "wrong" })).error, "BAD_PASS");
  }
  assert.deepEqual(await post("auth", { pass }), { ok: true });
  assert.equal((await post("create", { pass, scents: Array(5).fill("레몬"), teams: ["A"] })).error, "BAD_SCENTS");
  for (const teams of [[], ["A", " A "], Array.from({ length: 9 }, (_, i) => String(i))]) {
    assert.equal((await post("create", { pass, scents, teams })).error, "BAD_TEAMS");
  }
  assert.deepEqual(calls, []);
});

test("tarot requires teacher end and separate permission, even for a finished player or shared answers", async t => {
  const { post, attempts, calls } = classroom(t);
  const phase = phase => post("phase", {pass, phase});
  for (let scent_no = 1; scent_no <= 5; scent_no++) {
    attempts.push({ nickname: player.nickname, scent_no, correct: true, attempt_no: 1 });
  }
  assert.equal((await post("tarot", player)).error, "CLOSED");
  await post("reveal", {pass, revealed: true});
  assert.equal((await phase("tarot")).error, "GAME_ACTIVE");
  assert.equal((await phase("invalid")).error, "BAD_PHASE");
  assert.equal((await post("tarot", player)).error, "CLOSED");
  assert.equal((await phase("ended")).tarotOpen, false);
  assert.equal((await post("tarot", player)).error, "CLOSED");
  assert.equal((await post("guess", guess)).error, "GAME_ENDED");
  assert.ok(!calls.includes("AI"));
  assert.equal((await phase("tarot")).tarotOpen, true);
  for (const action of ["state", "status", "board"]) {
    const result = await post(action, action === "board" ? { pass, light: true } : player);
    assert.equal(result.gameEnded, true);
    assert.equal(result.tarotOpen, true);
  }
  assert.equal("tarotOpen" in await post("info"), false);
  assert.equal((await post("tarot")).error, "NO_PLAYER");
  assert.equal((await post("tarot", {...player, token: "other"})).error, "NO_PLAYER");
  assert.equal((await post("tarot", {...player, code: "2345"})).error, "NO_ROOM");
  assert.match((await post("tarot", player)).html, /class="fan locked"/);
  await phase("ended");
  assert.equal((await post("tarot", player)).error, "CLOSED");
  await phase("tarot");
  await phase("game");
  const after = await post("status", player);
  assert.deepEqual(after, {gameEnded: false, tarotOpen: false, revealed: false});
  assert.equal((await post("state", player)).attempts.length, 5);
});

test("tarot questions are rejected before authorization and immediately after revocation", async t => {
  const { post, calls } = classroom(t);
  const question = () => ask({method: "POST", body: {code:"1234", ...player, question:"안녕하세요?"}},
    { status(status){ return {json(){return status;}}; } });
  assert.equal(await question(), 403);
  await post("phase", {pass, phase:"ended"});
  assert.equal(await question(), 403);
  await post("phase", {pass, phase:"tarot"});
  assert.equal(await question(), 200);
  await post("phase", {pass, phase:"game"});
  assert.equal(await question(), 403);
  assert.equal(calls.filter(c => c === "AI").length, 1);
});

test("a late AI response cannot score after the teacher ends the game", async t => {
  const { post, answer, attempts } = classroom(t);
  answer.endWhilePending = true;
  assert.equal((await post("guess", guess)).error, "GAME_ENDED");
  assert.equal(attempts.length, 0);
});

test("teacher board counts solved, exhausted, ongoing and untouched bottles separately", async t => {
  const { post, attempts } = classroom(t);
  for (const [scent_no, results] of [[1, [true]], [2, [false, true]], [3, [false, false, false]], [4, [false]]]) {
    results.forEach((correct, i) => attempts.push({ nickname: "a|b", scent_no, correct, attempt_no: i + 1 }));
  }
  const board = await post("board", { pass, light: true });
  assert.equal(board.attemptCount, 7);
  assert.deepEqual(board.participants.find(p => p.nickname === "a|b"),
    { nickname: "a|b", team: "도서관", score: 5, tries: 7, solved: 2, completed: 3 });
  assert.equal(board.participants.find(p => p.nickname === "a").score, 0);
  assert.deepEqual(board.top.map(p => p.nickname), ["a|b"]);
  assert.equal(board.teamScores[0].average, 2.5);
});

test("student answers appear only during reveal, which also suspends guesses", async t => {
  const { post, calls } = classroom(t);
  for (const revealed of [false, true, false]) {
    await post("reveal", { pass, revealed });
    for (const action of ["state", "status"]) {
      const out = await post(action, player);
      assert.equal(out.revealed, revealed);
      if (revealed) assert.deepEqual(out.answers, scents);
      else assert.equal("answers" in out, false);
    }
    if (revealed) assert.equal((await post("guess", guess)).error, "REVEALED");
  }
  assert.ok(!calls.includes("AI") && !calls.includes("attempt"));
  assert.equal((await post("guess", guess)).correct, true);
});

test("a correct answer is scored once and masked in both feedback and history", async t => {
  const { post, attempts } = classroom(t);
  const result = await post("guess", guess);
  assert.equal(result.correct, true);
  assert.equal(result.points, 3);
  assert.equal(result.guess, null);
  assert.equal(result.ask, "");
  assert.equal(attempts[0].ai_guess, "레몬");
  const state = await post("state", player);
  assert.equal(state.attempts[0].ai_guess, null);
  assert.doesNotMatch(JSON.stringify([result, state]), /레몬/);
  assert.equal((await post("guess", guess)).error, "DONE");
  assert.equal(attempts.length, 1);
});

test("invalid input never reaches AI and an invalid AI choice consumes no attempt", async t => {
  const { post, calls, answer, attempts } = classroom(t);
  assert.equal((await post("guess", { ...guess, scent_no: 6 })).error, "BAD_SCENT");
  assert.equal((await post("guess", { ...guess, description: "달아요" })).error, "TOO_SHORT");
  assert.equal((await post("guess", { ...guess, description: "페퍼 민트처럼 시원한 향기예요" })).error, "BANNED");
  assert.ok(!calls.includes("AI"));
  answer.guess = "후보 밖";
  assert.equal((await post("guess", guess)).error, "EMPTY");
  assert.equal(attempts.length, 0);
});

test("teacher permission expires, and a reused code cannot inherit it", async t => {
  const {post, room} = classroom(t);
  await post("phase", {pass, phase:"ended"});
  await post("phase", {pass, phase:"tarot"});
  const created = room.created_at;
  room.created_at = "new-class";
  assert.equal((await post("tarot", player)).error, "CLOSED");
  room.created_at = created;
  const now = Date.now();
  t.mock.method(Date, "now", () => now + 12 * 3600 * 1000 + 1);
  assert.equal((await post("tarot", player)).error, "CLOSED");
  assert.equal((await post("status", player)).gameEnded, true);
});
