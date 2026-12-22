const { getCache } = require("@vercel/functions");
const { createHmac } = require("node:crypto");
const phases = getCache({namespace: "ai-smell-class-v1"});

async function db(action, data, fn) {
  const url = process.env.SMELL_SUPABASE_URL;
  const key = process.env.SMELL_SUPABASE_KEY;
  const secret = process.env.SMELL_DB_SECRET;
  if (!url || !key || !secret) throw new Error("DB_NOT_READY");
  const r = await fetch(url + "/rest/v1/rpc/" + (fn || "smell_api"), {
    method: "POST",
    headers: { "content-type": "application/json", apikey: key, authorization: "Bearer " + key },
    body: JSON.stringify({ p_secret: secret, p_action: action, p_data: data || {} }),
  });
  if (!r.ok) {
    console.error("DB 오류:", r.status, await r.text());
    throw new Error("DB_ERROR");
  }
  return r.json();
}

// Only the temporary class phase is shared across function instances. The
// original creation time separates two sessions that reuse a four-digit code.
const phaseKey = room => createHmac("sha256", process.env.SMELL_DB_SECRET)
  .update(JSON.stringify([room.code, room.created_at])).digest("hex");

async function phaseState(room) {
  const value = await phases.get(phaseKey(room));
  const gameEnded = value?.phase === "ended" || value?.phase === "tarot";
  const tarotOpen = value?.phase === "tarot" && value.until > Date.now();
  return {gameEnded, tarotOpen};
}

async function changePhase(room, phase) {
  if (phase === "tarot" && !(await phaseState(room)).gameEnded) return {error:"GAME_ACTIVE"};
  if (phase === "game" && room.revealed) {
    const result = await db("reveal", {code:room.code, revealed:false});
    if (result.error) return {error:"SERVER_ERROR"};
  }
  const until = phase === "tarot" ? Date.now() + 12 * 3600 * 1000 : 0;
  await phases.set(phaseKey(room), {phase, until}, {name:"class-phase", ttl:30 * 86400});
  const current = await phaseState(room);
  if (current.gameEnded !== (phase !== "game") || current.tarotOpen !== (phase === "tarot")) {
    return {error:"SERVER_ERROR"};
  }
  return {...current, revealed: phase === "game" ? false : room.revealed};
}

// Reuse the same membership check as the student's game page. Nothing from the
// player's history goes into the shared cache or the activity template.
async function studentStatus({code, nickname, token}) {
  if (![code, nickname, token].every(v => typeof v === "string" && v.length > 0) ||
      !/^\d{4}$/.test(code) || nickname.length > 10 || token.length > 40) {
    return {error: "NO_PLAYER"};
  }
  const [info, player] = await Promise.all([db("room", {code}), db("state", {code, nickname, token})]);
  if (info.error || info.room?.code !== code) return {error: "NO_ROOM"};
  if (player.error || !Array.isArray(player.attempts)) return {error: "NO_PLAYER"};
  return {room: info.room, ...await phaseState(info.room)};
}

module.exports = {db, phaseState, changePhase, studentStatus};
