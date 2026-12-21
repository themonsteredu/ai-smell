// Run with node --test tests/game.test.js. All requests stay in this test process.
const { test } = require("node:test");
const assert = require("node:assert/strict");

const pass = "test-only";
Object.assign(process.env, {
  TEACHER_PASS: pass, ANTHROPIC_API_KEY: "test",
  SMELL_SUPABASE_URL: "https://db.invalid", SMELL_SUPABASE_KEY: "test", SMELL_DB_SECRET: "test",
});
const handler = require("../api/game");
const scents = ["레몬", "오렌지", "민트", "라벤더", "편백"];
const player = { nickname: "a|b", team: "도서관", token: "test-token" };
const guess = { ...player, scent_no: 1, description: "노란 사탕처럼 시고 상큼해요" };

function classroom(t) {
  const room = { code: "1234", scents, candidates: scents, teams: ["도서관"], revealed: false };
  const players = [player, { nickname: "a", team: "도서관" }];
  const attempts = [];
  const calls = [];
  const answer = { guess: "레몬", reason: "레몬이 떠올랐어요.", ask: "얼마나 강한가요?" };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url === "https://api.anthropic.com/v1/messages") {
      calls.push("AI");
      return Response.json({ content: [{ type: "text", text: JSON.stringify(answer) }] });
    }
    assert.ok(url.startsWith("https://db.invalid/rest/v1/rpc/"));
    const { p_action: action, p_data: data } = JSON.parse(init.body);
    calls.push(action);
    switch (action) {
      case "all": return Response.json({ room, players, attempts });
      case "room": return Response.json({ room });
      case "state": return Response.json({ team: player.team, attempts });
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
  return { post, attempts, calls, answer };
}

test("teacher authentication and invalid room settings need no database call", async t => {
  const { post, calls } = classroom(t);
  for (const action of ["auth", "board", "reveal", "practice", "create", "coach"]) {
    assert.equal((await post(action, { pass: "wrong" })).error, "BAD_PASS");
  }
  assert.deepEqual(await post("auth", { pass }), { ok: true });
  assert.equal((await post("create", { pass, scents: Array(5).fill("레몬"), teams: ["A"] })).error, "BAD_SCENTS");
  for (const teams of [[], ["A", " A "], Array.from({ length: 9 }, (_, i) => String(i))]) {
    assert.equal((await post("create", { pass, scents, teams })).error, "BAD_TEAMS");
  }
  assert.deepEqual(calls, []);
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
