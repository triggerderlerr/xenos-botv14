#!/usr/bin/env node
/**
 * Evaluation suite for /ai-yonet.
 *
 * Offline checks (always run):
 *   node scripts/eval-ai-yonet.js
 *
 * Live Gemini API checks (when GEMINI_API_KEY is set):
 *   GEMINI_API_KEY=... node scripts/eval-ai-yonet.js
 */
const assert = require("assert");
const aiYonet = require("../commands/xenos-developer/ai-yonet");
const { askGemini, buildReplyEmbed, stripSnowflake, describeAction } = aiYonet._internal;

const ACTIVE_CHANNEL = { id: "100000000000000001", name: "bot-command" };
const FREE_GAMES_CH = { id: "100000000000000002", name: "free-games" };
const PRODUCT_CH = { id: "100000000000000003", name: "hwid-spoofer" };

function makeFakeGuild() {
  const channels = new Map([
    [ACTIVE_CHANNEL.id, { id: ACTIVE_CHANNEL.id, name: ACTIVE_CHANNEL.name, type: 0, parentId: null }],
    [FREE_GAMES_CH.id, { id: FREE_GAMES_CH.id, name: FREE_GAMES_CH.name, type: 0, parentId: null }],
    [PRODUCT_CH.id, { id: PRODUCT_CH.id, name: PRODUCT_CH.name, type: 0, parentId: "100000000000000099" }],
    ["100000000000000099", { id: "100000000000000099", name: "Products", type: 4, parentId: null }],
  ]);
  const roles = new Map([
    ["200000000000000001", { id: "200000000000000001", name: "Free Games", position: 1, managed: false }],
    ["200000000000000002", { id: "200000000000000002", name: "Member", position: 2, managed: false }],
  ]);
  const emojis = new Map([
    ["300000000000000001", { id: "300000000000000001", name: "verify1", animated: false }],
  ]);
  return {
    id: "999999999999999999",
    name: "Xenos Test Sunucusu",
    channels: { cache: channels },
    roles: { cache: roles },
    emojis: { cache: emojis },
    members: { cache: new Map() },
    client: { users: { cache: new Map() } },
  };
}

function runOfflineChecks() {
  assert.strictEqual(stripSnowflake("<#123456789012345678>"), "123456789012345678");
  assert.strictEqual(stripSnowflake("<@&123456789012345678>"), "123456789012345678");
  assert.strictEqual(stripSnowflake("<@!123456789012345678>"), "123456789012345678");
  assert.strictEqual(stripSnowflake("123456789012345678"), "123456789012345678");

  const emb = buildReplyEmbed({
    title: "Test Başlık",
    description: "Test açıklama",
    color: "#14b8a6",
    fields: [{ name: "Üyeler", value: "Yok", inline: true }],
  });
  assert.ok(emb, "buildReplyEmbed should return an EmbedBuilder");
  assert.strictEqual(emb.toJSON().title, "Test Başlık");
  assert.strictEqual(buildReplyEmbed(null), null);
  assert.strictEqual(buildReplyEmbed({}), null);

  const g = makeFakeGuild();
  const desc = describeAction({ type: "send_message", channelId: "here", content: "hi" }, g, ACTIVE_CHANNEL);
  assert.ok(desc.includes("bot-command"), `Expected bot-command in description, got: ${desc}`);

  console.log("[OFFLINE] All checks passed.");
}

const LIVE_CASES = [
  {
    name: "whitelist embed list",
    prompt: "Whitelisti olan kullanıcıları embed içerisinde listele",
    check: (plan) => {
      assert.strictEqual(plan.actions.length, 0, "Should not use actions for read-only listing");
      assert.ok(plan.replyEmbed, "Should populate replyEmbed");
    },
  },
  {
    name: "concrete product plan",
    prompt: "product kanalları için bir plan oluştur",
    check: (plan) => {
      const text = `${plan.summary || ""}\n${plan.replyEmbed?.description || ""}`;
      assert.ok(text.length > 80, "Plan should contain concrete details, not an empty promise");
    },
  },
  {
    name: "reaction role in free-games",
    prompt: "free-games kanalına :verify1: emojisine basınca Free Games rolünü veren mesaj at",
    check: (plan) => {
      const rr = plan.actions.find((a) => a.type === "create_reaction_role");
      assert.ok(rr, "Expected create_reaction_role action");
      assert.strictEqual(stripSnowflake(rr.channelId), FREE_GAMES_CH.id);
      assert.strictEqual(stripSnowflake(rr.roleId), "200000000000000001");
    },
  },
  {
    name: "button role panel in free-games",
    prompt: "free-games kanalına butonlu Free Games rol paneli at",
    check: (plan) => {
      const rp = plan.actions.find((a) => a.type === "create_role_panel");
      assert.ok(rp, "Expected create_role_panel action");
      assert.strictEqual(stripSnowflake(rp.channelId), FREE_GAMES_CH.id);
    },
  },
  {
    name: "send message here",
    prompt: "Buraya selam yaz",
    check: (plan) => {
      const sm = plan.actions.find((a) => a.type === "send_message");
      assert.ok(sm, "Expected send_message action");
      assert.strictEqual(stripSnowflake(sm.channelId), ACTIVE_CHANNEL.id);
    },
  },
  {
    name: "toggle kufur engel",
    prompt: "küfür engelini aç",
    check: (plan) => {
      const st = plan.actions.find((a) => a.type === "set_setting");
      assert.ok(st, "Expected set_setting action");
    },
  },
  {
    name: "preview uses future tense",
    prompt: "free-games kanalına duyuru mesajı gönder: yarın yeni oyunlar geliyor",
    check: (plan) => {
      assert.ok(plan.actions.length >= 1, "Expected send_message action");
      assert.ok(!/\b(gönderdim|yaptım|oluşturdum)\b/i.test(plan.summary), `Preview used past tense: ${plan.summary}`);
    },
  },
];

async function runLiveChecks() {
  if (!process.env.GEMINI_API_KEY) {
    console.log("[LIVE] Skipped (GEMINI_API_KEY not set).");
    return;
  }
  const guild = makeFakeGuild();
  let passed = 0;
  let failed = 0;

  for (const tc of LIVE_CASES) {
    try {
      const plan = await askGemini(guild, tc.prompt, [], ACTIVE_CHANNEL);
      tc.check(plan);
      console.log(`[PASS] ${tc.name}`);
      passed++;
    } catch (err) {
      console.error(`[FAIL] ${tc.name}: ${err.message}`);
      failed++;
    }
  }

  console.log(`[LIVE] ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

(async () => {
  runOfflineChecks();
  await runLiveChecks();
})();
