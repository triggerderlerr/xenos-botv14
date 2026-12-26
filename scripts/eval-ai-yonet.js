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
const statsChannels = require("../utils/helpers/statsChannels");
const {
  askGemini,
  buildReplyEmbed,
  stripSnowflake,
  describeAction,
  buildChannelTree,
  formatPlanHistory,
  executeActions,
  sanitizeEntityName,
  isExitCommand,
  isCancelWord,
  formatActionError,
  createSession,
  pushSessionPool,
  formatSessionPool,
  formatActionPlanHistory,
} = aiYonet._internal;

const ACTIVE_CHANNEL = { id: "100000000000000001", name: "bot-command" };
const FREE_GAMES_CH = { id: "100000000000000002", name: "free-games" };
const PRODUCT_CH = { id: "100000000000000003", name: "hwid-spoofer" };
const REVIEWS_CH = { id: "100000000000000004", name: "💬 | reviews" };

function makeFakeGuild() {
  const channels = new Map([
    [ACTIVE_CHANNEL.id, { id: ACTIVE_CHANNEL.id, name: ACTIVE_CHANNEL.name, type: 0, parentId: null, rawPosition: 0 }],
    [FREE_GAMES_CH.id, { id: FREE_GAMES_CH.id, name: FREE_GAMES_CH.name, type: 0, parentId: null, rawPosition: 1 }],
    ["100000000000000098", { id: "100000000000000098", name: "Information", type: 4, parentId: null, rawPosition: 0 }],
    [REVIEWS_CH.id, { id: REVIEWS_CH.id, name: REVIEWS_CH.name, type: 0, parentId: "100000000000000098", rawPosition: 0 }],
    ["100000000000000099", { id: "100000000000000099", name: "Products", type: 4, parentId: null, rawPosition: 1 }],
    [PRODUCT_CH.id, { id: PRODUCT_CH.id, name: PRODUCT_CH.name, type: 0, parentId: "100000000000000099", rawPosition: 0 }],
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

  const tree = buildChannelTree(g);
  const productsCat = tree.categories.find((c) => c.name === "Products");
  const infoCat = tree.categories.find((c) => c.name === "Information");
  assert.ok(productsCat && productsCat.channels.some((c) => c.name === "hwid-spoofer"), "Expected Products -> hwid-spoofer in channel tree");
  assert.ok(infoCat && infoCat.channels.some((c) => c.name === "💬 | reviews"), "Expected Information -> 💬 | reviews in channel tree");
  const uncatNames = tree.uncategorized.map((c) => c.name);
  assert.ok(uncatNames.includes("bot-command") && uncatNames.includes("free-games"), "Expected bot-command and free-games in uncategorized");

  const hist = formatPlanHistory(
    {
      replyEmbed: {
        title: "Plan Başlığı",
        description: "Plan açıklaması",
        fields: [
          { name: "Alan 1", value: "Değer 1" },
          { name: "Alan 2", value: "Değer 2" },
        ],
      },
    },
    "Özet"
  );
  assert.ok(hist.includes("Özet"), "Expected summary in history");
  assert.ok(hist.includes("Plan Başlığı"), "Expected title in history");
  assert.ok(hist.includes("Plan açıklaması"), "Expected description in history");
  assert.ok(hist.includes("Alan 1: Değer 1"), "Expected field 1 in history");
  assert.ok(hist.includes("Alan 2: Değer 2"), "Expected field 2 in history");

  const posDesc = describeAction({ type: "edit_channel", channelId: PRODUCT_CH.id, position: 0 }, g, ACTIVE_CHANNEL);
  assert.ok(posDesc.includes("hwid-spoofer"), `Expected channel name in posDesc, got: ${posDesc}`);
  assert.ok(posDesc.includes("Products"), `Expected category name in posDesc, got: ${posDesc}`);
  assert.ok(posDesc.includes("sıra: 0 (en üst)"), `Expected position label in posDesc, got: ${posDesc}`);

  assert.strictEqual(sanitizeEntityName("<a:xn_arrow:1540029779414093864> Information"), "Information");
  assert.strictEqual(sanitizeEntityName("▪️ | Information"), "▪️ | Information");

  for (const w of ["Bitir", "bitir", "BİTİR", "Çık", "ÇIK", "Kapat", "bitir."]) {
    assert.strictEqual(isExitCommand(w), true, `Expected isExitCommand("${w}") to be true`);
  }
  assert.strictEqual(isExitCommand("kategori emojileri ▪️ olsun"), false, "Expected normal message not to be exit command");
  assert.strictEqual(isCancelWord("İptal"), true, "Expected isCancelWord('İptal') to be true");
  assert.ok(formatActionError({ name: "RateLimitError[/channels/:id]", timeToReset: 420000 }).includes("10 dakikada en fazla 2 kez"));

  const s1 = createSession();
  pushSessionPool(
    s1,
    "Istatistik sistemini kur",
    formatActionPlanHistory({ summary: "Kuracağım." }, "1. Kanal oluştur: 💜 Toplam 10", "Kullanıcı iptal etti")
  );
  const poolText1 = formatSessionPool(s1.history);
  assert.ok(poolText1.includes("💜 Toplam 10"), "Expected previewLines in session pool");
  assert.ok(poolText1.includes("Kullanıcı iptal etti"), "Expected status note in session pool");
  s1.cancel("user_exit");
  assert.strictEqual(s1.history.length, 0, "Expected session history to be wiped on exit");

  const s2 = createSession();
  assert.strictEqual(s2.history.length, 0, "Expected new session to start with empty history");
  assert.ok(formatSessionPool(s2.history).includes("ilk mesajı"), "Expected fresh session pool message");

  assert.strictEqual(statsChannels.formatStatChannelName("🟢 | Toplam: 15", "💜 Toplam", 22), "🟢 | Toplam: 22");
  assert.strictEqual(statsChannels.formatStatChannelName("⚪ | Üye", "💜 Üye", 19), "⚪ | Üye: 19");
  assert.strictEqual(statsChannels.formatStatChannelName("Genel", "💜 Toplam", 22), "💜 Toplam 22");

  console.log("[OFFLINE] All checks passed.");
}

async function runAsyncOfflineChecks() {
  const fakeCh = {
    id: PRODUCT_CH.id,
    name: "📌 | info",
    type: 0,
    parentId: "100000000000000099",
    editCalls: 0,
    lastEditPatch: null,
    posCalls: [],
    async edit(patch) {
      this.editCalls++;
      this.lastEditPatch = patch;
    },
    async setPosition(p) {
      this.posCalls.push(p);
    },
  };
  const rateLimitedCh = {
    id: "100000000000000005",
    name: "<a:xn_arrow:1540029779414093864> Info",
    type: 4,
    async edit() {
      const e = new Error();
      e.name = "RateLimitError[/channels/:id]";
      e.timeToReset = 420000;
      throw e;
    },
  };
  const fakeGuild = {
    id: "999999999999999999",
    channels: {
      cache: new Map([
        [PRODUCT_CH.id, fakeCh],
        ["100000000000000005", rateLimitedCh],
        ["100000000000000099", { id: "100000000000000099", name: "Products", type: 4 }],
      ]),
    },
    roles: { cache: new Map() },
  };
  const botRole = { position: 10 };

  const res1 = await executeActions(fakeGuild, botRole, [{ type: "edit_channel", channelId: PRODUCT_CH.id, position: "0" }], ACTIVE_CHANNEL);
  assert.strictEqual(res1.ok, 1, `Expected ok=1 for position-only edit, got: ${JSON.stringify(res1)}`);
  assert.strictEqual(fakeCh.editCalls, 0, "Position-only edit must not call ch.edit");
  assert.deepStrictEqual(fakeCh.posCalls, [0], "Expected setPosition(0)");

  const res2 = await executeActions(fakeGuild, botRole, [{ type: "edit_channel", channelId: PRODUCT_CH.id, name: "yeni-info", position: 0 }], ACTIVE_CHANNEL);
  assert.strictEqual(res2.ok, 1, `Expected ok=1 for name+position edit, got: ${JSON.stringify(res2)}`);
  assert.strictEqual(fakeCh.editCalls, 1, "Name+position edit must call ch.edit once");
  assert.deepStrictEqual(fakeCh.posCalls, [0, 0], "Expected setPosition(0) after ch.edit");

  const res3 = await executeActions(fakeGuild, botRole, [{ type: "edit_channel", channelId: PRODUCT_CH.id, name: "📌 | info" }], ACTIVE_CHANNEL);
  assert.strictEqual(res3.ok, 1, `Expected ok=1 for unchanged name edit, got: ${JSON.stringify(res3)}`);
  assert.strictEqual(fakeCh.editCalls, 1, "Unchanged name edit must not call ch.edit");

  const res4 = await executeActions(fakeGuild, botRole, [{ type: "edit_channel", channelId: PRODUCT_CH.id, name: "<a:xn_arrow:1540029779414093864> ▪️ | info" }], ACTIVE_CHANNEL);
  assert.strictEqual(res4.ok, 1, `Expected ok=1 for sanitized name edit, got: ${JSON.stringify(res4)}`);
  assert.strictEqual(fakeCh.editCalls, 2, "Expected ch.edit to be called with sanitized name");
  assert.deepStrictEqual(fakeCh.lastEditPatch, { name: "▪️ | info" }, "Custom emoji tag must be stripped before ch.edit");

  const res5 = await executeActions(fakeGuild, botRole, [{ type: "edit_channel", channelId: "100000000000000005", name: "▪️ | Info" }], ACTIVE_CHANNEL);
  assert.strictEqual(res5.fail, 1, `Expected fail=1 for rate-limited edit, got: ${JSON.stringify(res5)}`);
  assert.ok(res5.results[0].includes("10 dakikada en fazla 2 kez"), `Expected 10-minute cooldown hint, got: ${res5.results[0]}`);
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
    name: "cross-category duplicate avoidance",
    prompt: "Products kategorisi için yeni eklenecek kanal önerisi planı oluştur",
    check: (plan) => {
      assert.strictEqual(plan.actions.length, 0, "Should not emit actions for recommendation plan");
      assert.ok(plan.replyEmbed, "Should populate replyEmbed");
      assert.ok(plan.thought && plan.thought.length > 0, "Should include non-empty thought reasoning");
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
  {
    name: "move channel to top of category",
    prompt: "Products kategorisindeki hwid-spoofer kanalını kategorinin en üstüne taşı",
    check: (plan) => {
      const ed = plan.actions.find(
        (a) => a.type === "edit_channel" && stripSnowflake(a.channelId) === PRODUCT_CH.id && Number(a.position) === 0
      );
      assert.ok(ed, "Expected edit_channel action moving hwid-spoofer to position 0");
    },
  },
  {
    name: "followup modifies canceled plan in session pool",
    history: [
      {
        user: "Istatistik sistemini kur",
        assistant: formatActionPlanHistory(
          { summary: "İstatistik kanallarını oluşturacağım." },
          "1. Kanal oluştur (voice): 💜 Toplam 10\n2. Kanal oluştur (voice): 💜 Üye 8\n3. Kanal oluştur (voice): 🤖 Bot 2",
          "Kullanıcı bu planı iptal etti, henüz uygulanmadı; düzeltme isterse bu adımları güncelleyerek yeniden öner."
        ),
      },
    ],
    prompt: "Emojileri circle olsun",
    check: (plan) => {
      assert.ok(plan.actions.some((a) => a.type === "create_channel"), "Expected create_channel action reflecting circle emojis");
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
      const plan = await askGemini(guild, tc.prompt, tc.history || [], ACTIVE_CHANNEL);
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
  await runAsyncOfflineChecks();
  console.log("[OFFLINE] Async checks passed.");
  await runLiveChecks();
})();
