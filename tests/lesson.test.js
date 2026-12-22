const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { runInNewContext } = require("node:vm");

const source = name => readFileSync(resolve(__dirname, "..", name), "utf8");
test("all required slides before student entry have a teacher script totalling ten minutes", () => {
  const plan = runInNewContext(source("lesson-plan.js") + "\nLESSON_PLAN");
  const slides = source("ppt.html").split('<section class="sl').slice(1);
  const entry = slides.findIndex(slide => slide.includes('id="qr"'));
  assert.equal(entry, 13);
  const required = slides.slice(0, entry).flatMap((slide, i) =>
    slide.split(">")[0].includes("data-extra") ? [] : [String(i + 1)]);
  assert.deepEqual(Object.keys(plan), required);
  for (const step of Object.values(plan)) {
    assert.ok(Number.isInteger(step.seconds) && step.seconds > 0);
    for (const key of ["title", "say", "action", "backup"]) assert.ok(step[key].trim());
  }
  assert.equal(Object.values(plan).reduce((total, s) => total + s.seconds, 0), 600);
  assert.equal(plan[9].seconds, 120);
  assert.equal(plan[10].seconds + plan[11].seconds, 120);
  assert.equal(plan[12].seconds + plan[13].seconds, 120);
});

test("home keeps class entry without exposing extra activities to students", () => {
  const home = source("index.html");
  assert.match(home, /action="game.html"/);
  assert.match(home, /href="teacher\.html"/);
  assert.doesNotMatch(home, /tarot|타로|job\.html|직업 탐색/i);
  assert.doesNotMatch(source("student.js"), /job\.html/);
});

test("the original tarot design and images are preserved", () => {
  const tarot = source("private/tarot.html");
  for (const path of ["cover", "hero", "back"]) assert.ok(tarot.includes("cards/" + path + ".jpg"));
  const images = new Set(tarot.match(/cards\/\d\d\.jpg/g));
  assert.equal(images.size, 42);
  for (const path of images) assert.ok(readFileSync(resolve(__dirname, "..", path)).length);
  assert.ok(tarot.includes("내 마음을 감싸는<br>위로의 향기"));
  assert.match(tarot, /class="fan locked"/);
});
