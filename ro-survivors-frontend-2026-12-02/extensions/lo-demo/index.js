// Lo 的 RO 自訂範例 MOD：風格標記、自訂單人遠征、單人世界王副本。
// 世界王獎勵使用 MOD 自有貨幣「黃金波利幣」，存於本機，不改角色存檔。

function rewardState(characterId) {
  const key = `lo-demo.world-boss-reward.v1.${characterId || "guest"}`;
  let state = { coins: 0, cards: 0, lastClaimDate: "" };
  try { state = { ...state, ...JSON.parse(localStorage.getItem(key) || "{}") }; } catch {}
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" }).format(new Date());
  return {
    today,
    state,
    claim() {
      if (state.lastClaimDate === today) return { claimed: false, ...state };
      state.coins += 100;
      const gotCard = Math.random() < 0.1;
      if (gotCard) state.cards += 1;
      state.lastClaimDate = today;
      try { localStorage.setItem(key, JSON.stringify(state)); } catch {}
      return { claimed: true, gotCard, ...state };
    },
  };
}

function mountBoss(game, native, gearScore = 0, characterId = "") {
  const limit = 180; // 3 分鐘
  const bossHp = Math.round(30000 + Math.max(0, gearScore) * 80);
  let boss = null;
  let elapsed = 0;
  let ended = false;

  const hud = document.createElement("div");
  hud.style.cssText = [
    "position:fixed", "left:50%", "top:64px", "transform:translateX(-50%)",
    "z-index:30", "pointer-events:none", "text-align:center", "color:#fff",
    "font:700 15px/1.35 system-ui,sans-serif", "text-shadow:0 1px 3px #000",
    "background:linear-gradient(#2b5ea7,#173d73)", "border:2px solid #d9b45b",
    "border-radius:10px", "padding:7px 14px", "min-width:min(420px,86vw)",
  ].join(";");
  hud.textContent = "世界王：黃金波利王";
  document.body.append(hud);

  const finish = (title, message) => {
    if (ended) return;
    ended = true;
    hud.remove();
    void native.exit(`<p><b>${title}</b></p><p>${message}</p>`);
  };

  return {
    quitLabel: "離開世界王副本",
    start() {
      // 普隆德拉王座廳（與 PK 場相同的地圖範圍），把玩家放到大廳南側。
      game.bounds = { x0: 50 * 32, x1: 90 * 32 - 1, y0: 15 * 32, y1: 100 * 32 - 1 };
      if (game.player) {
        game.player.x = 70.5 * 32;
        game.player.y = 75.5 * 32;
        if (game.player.view) {
          game.player.view.x = game.player.x;
          game.player.view.y = game.player.y;
        }
        game.player.movePath = null;
      }
      game.updateCamera?.();

      game.nextHordeAt = 1e9;
      game.mvpUntil = -1;
      boss = game.spawnBoss?.("golden_poring_king", 70.5 * 32, 62.5 * 32);
      if (boss) {
        boss.def = { ...boss.def, hp: bossHp };
        boss.maxHp = bossHp;
        boss.hp = bossHp;
      }
      native.announce?.("黃金波利王出現了！3 分鐘內擊倒牠");
    },
    update(dt) {
      if (ended) return;
      elapsed += Math.min(dt || 0, 0.1);
      const left = Math.max(0, Math.ceil(limit - elapsed));
      const hp = boss ? Math.max(0, Math.ceil(boss.hp)) : bossHp;
      const pct = boss ? Math.max(0, Math.min(100, Math.round((boss.hp / bossHp) * 100))) : 100;
      hud.textContent = `世界王：黃金波利王　HP ${hp.toLocaleString()}（${pct}%）　剩餘 ${left} 秒`;

      if (boss && (boss.dead || boss.hp <= 0)) {
        const reward = rewardState(characterId).claim();
        finish("討伐成功！", reward.claimed
          ? `你擊倒了黃金波利王，獲得黃金波利幣 100 枚${reward.gotCard ? "，還掉落了黃金波利卡！" : "。"}目前持有 ${reward.coins} 枚、黃金波利卡 ${reward.cards} 張。獎勵每天可領一次。`
          : `你擊倒了黃金波利王。今天的獎勵已領過，目前持有黃金波利幣 ${reward.coins} 枚、黃金波利卡 ${reward.cards} 張，明天再來。`);
      } else if (game.hp <= 0) {
        finish("討伐失敗", "你倒下了，回到南門再挑戰一次吧。");
      } else if (elapsed >= limit) {
        finish("時間到", "黃金波利王逃走了，下次再來挑戰。");
      }
    },
    quit() {
      finish("離開副本", "你離開了世界王副本。");
    },
    destroy() {
      hud.remove();
    },
  };
}

export const loDemo = {
  id: "lo-demo",
  apiVersion: 1,

  // 2) 自訂單人遠征：新增兩隻自訂怪物，加入普隆德拉原野單人遠征第一波。
  monsters: [
    {
      id: "golden_poring", sprite: "poring", name: "Golden Poring",
      level: 5, hp: 180, speed: 78, damage: 6, exp: 8, radius: 16,
      tint: 0xffe680, scale: 1.3,
    },
    {
      id: "tangyuan_elite", sprite: "poring", name: "Tangyuan Elite",
      level: 10, hp: 900, speed: 62, damage: 12, exp: 40, radius: 22,
      tint: 0xfff3d6, scale: 1.9, aura: 0xffd24a,
    },
    {
      id: "golden_poring_king", sprite: "poring", name: "Golden Poring King",
      level: 50, hp: 30000, speed: 58, damage: 28, exp: 0, radius: 34,
      boss: "mvp", scale: 1.6,
    },
  ],
  translations: {
    "zh-TW": {
      "Golden Poring": "黃金波利",
      "Tangyuan Elite": "湯圓菁英波利",
      "Golden Poring King": "黃金波利王",
    },
  },
  gearSources: {
    golden_poring: "poring",
    tangyuan_elite: "poring",
  },
  // 重複加入怪物池，提高出現率，讓玩家一眼就能看到自訂怪。
  soloWaves: [
    ...Array.from({ length: 6 }, () => ({ stage: "prontera", wave: 0, monster: "golden_poring" })),
    ...Array.from({ length: 2 }, () => ({ stage: "prontera", wave: 0, monster: "tangyuan_elite" })),
  ],

  // 3) 單人世界王副本：南門新增 NPC，交談後直接進入王座廳打王。
  townNpcs: [
    {
      id: "lo-world-boss",
      sheet: "npc_royalguard",
      name: "世界王副本管理員",
      action: "挑戰黃金波利王",
      southGate: { x: 8, y: 1.5, dir: 5 },
      open(context) {
        context.solo("世界王副本管理員", () => {
          const ok = context.launchScene({
            map: "prt_throne",
            bgm: "prontera",
            mood: "hall",
            areas: [{ name: "黃金波利王副本", x0: 49, y0: 12, x1: 91, y1: 102 }],
            target: "golden_poring_king",
            title: "世界王副本：黃金波利王",
            loading: "正在前往普隆德拉王座廳…",
            mount: (game, native) => mountBoss(game, native, context.character()?.gearScore ?? 0, context.character()?.id ?? ""),
          });
          if (ok === false) {
            context.showDialog(
              "世界王副本管理員",
              "<p>副本暫時無法開啟，請重新整理後再試。</p>",
              [{ label: "關閉", primary: true }],
            );
          }
        });
      },
    },
  ],

  hooks: {
    // 1) 風格範例：右下角站名標記（RO 藍＋金邊）。
    ready() {
      const badge = document.createElement("div");
      badge.textContent = "湯圓伺服器・RO 自訂版";
      badge.style.cssText = [
        "position:fixed", "right:10px", "bottom:10px", "z-index:20",
        "pointer-events:none", "color:#fff", "font:700 13px/1.2 system-ui,sans-serif",
        "background:linear-gradient(#2b5ea7,#173d73)", "border:2px solid #d9b45b",
        "border-radius:999px", "padding:6px 12px", "text-shadow:0 1px 2px #000",
      ].join(";");
      document.body.append(badge);
      return () => badge.remove();
    },
    battle({ stage, party, stats }) {
      if (party || stage !== "prontera") return;
      const banner = document.createElement("div");
      banner.style.cssText = [
        "position:fixed", "left:10px", "bottom:10px", "z-index:20",
        "pointer-events:none", "color:#fff", "font:700 13px/1.35 system-ui,sans-serif",
        "background:#173d73cc", "border:2px solid #d9b45b", "border-radius:10px",
        "padding:6px 10px", "text-shadow:0 1px 2px #000",
      ].join(";");
      const update = () => {
        const s = stats();
        banner.textContent = `自訂遠征：黃金波利出沒中｜擊倒 ${s.kills}｜Lv.${s.level}`;
      };
      document.body.append(banner);
      update();
      const timer = setInterval(update, 500);
      return () => {
        clearInterval(timer);
        banner.remove();
      };
    },
  },
};
