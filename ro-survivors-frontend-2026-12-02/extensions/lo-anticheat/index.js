// Lo 分站防外掛偵測 MOD（觀察＋警告模式，不自動封號）
//
// 設計原則：
// 1. 只看自己頁面內的訊號，不看其他分頁、檔案或瀏覽紀錄。
// 2. 單一訊號不處罰；多種異常累積到門檻才跳警告，並留下本機紀錄供站長人工確認。
// 3. GitHub Pages 是靜態網站，沒有自己的伺服器時，瀏覽器端偵測只能嚇阻與蒐證，
//    不能真正封號。真正的封號與獎勵驗證要等有自己的後端（Supabase／自架伺服器）後，
//    把 REPORT_ENDPOINT 填上，由伺服器收報告、人工審查再處分。

const REPORT_ENDPOINT = ""; // 之後有自己的後端再填，例如 "https://你的後端/anticheat-report"
const WARN_SCORE = 10;      // 累積分數到這個值跳警告
const LOG_KEY = "lo-anticheat.log.v1";
const MAX_LOG = 50;

export const loAnticheat = {
  id: "lo-anticheat",
  apiVersion: 1,
  hooks: {
    ready() {
      const startedAt = Date.now();
      let score = 0;
      let warned = false;
      const events = [];
      const cleanups = [];

      const log = (type, points, detail = "") => {
        score += points;
        events.push({ t: new Date().toISOString(), type, points, detail });
        try {
          const old = JSON.parse(localStorage.getItem(LOG_KEY) || "[]");
          old.push({ t: new Date().toISOString(), type, points, score });
          localStorage.setItem(LOG_KEY, JSON.stringify(old.slice(-MAX_LOG)));
        } catch {}
        if (score >= WARN_SCORE && !warned) {
          warned = true;
          showWarning();
          report();
        }
      };

      const report = () => {
        const payload = { startedAt, score, events, ua: navigator.userAgent };
        // 站長可在瀏覽器主控台輸入 __loAnticheatReport() 查看本次紀錄。
        globalThis.__loAnticheatReport = () => payload;
        if (!REPORT_ENDPOINT) return;
        try {
          navigator.sendBeacon?.(
            REPORT_ENDPOINT,
            new Blob([JSON.stringify(payload)], { type: "application/json" }),
          );
        } catch {}
      };
      globalThis.__loAnticheatReport = () => ({ startedAt, score, events });

      const showWarning = () => {
        const box = document.createElement("div");
        box.style.cssText = [
          "position:fixed", "left:50%", "top:18%", "transform:translateX(-50%)",
          "z-index:9999", "max-width:min(440px,90vw)", "color:#fff",
          "font:700 15px/1.6 system-ui,sans-serif", "text-align:center",
          "background:linear-gradient(#7a1f1f,#4a1010)", "border:2px solid #d9b45b",
          "border-radius:12px", "padding:16px 20px", "text-shadow:0 1px 3px #000",
          "box-shadow:0 8px 30px #000a",
        ].join(";");
        box.innerHTML =
          "偵測到異常操作<br>" +
          "<span style='font-weight:400;font-size:13px'>本站禁止使用腳本、巨集與自動遊玩工具。" +
          "請關閉相關工具後重新整理頁面；持續異常將留下紀錄並由站長人工審查。</span>";
        const btn = document.createElement("button");
        btn.textContent = "我知道了";
        btn.style.cssText =
          "display:block;margin:12px auto 0;padding:6px 22px;border-radius:999px;" +
          "border:2px solid #d9b45b;background:#173d73;color:#fff;font:700 14px system-ui;cursor:pointer";
        btn.onclick = () => box.remove();
        box.append(btn);
        document.body.append(box);
      };

      // 訊號 1：非真人輸入（腳本用 dispatchEvent 偽造的事件 isTrusted 為 false）
      let untrusted = 0;
      const onInput = (e) => {
        if (e.isTrusted === false) {
          untrusted += 1;
          if (untrusted === 3) log("untrusted-input", 6, "連續偽造輸入事件");
          else if (untrusted > 3 && untrusted % 20 === 0) log("untrusted-input", 2);
        }
        // 訊號 2：分頁在背景卻持續有輸入（背景掛機腳本常見）
        if (document.hidden && e.isTrusted === false) log("hidden-input", 3);
      };
      for (const type of ["keydown", "keyup", "mousedown", "click", "touchstart"]) {
        document.addEventListener(type, onInput, true);
        cleanups.push(() => document.removeEventListener(type, onInput, true));
      }

      // 訊號 3：點擊頻率異常（真人很難持續超過每秒 20 次）
      let clicks = [];
      const onClickRate = () => {
        const now = performance.now();
        clicks = clicks.filter((t) => now - t < 1000);
        clicks.push(now);
        if (clicks.length === 25) log("click-rate", 4, "1 秒內點擊 25 次以上");
      };
      document.addEventListener("mousedown", onClickRate, true);
      cleanups.push(() => document.removeEventListener("mousedown", onClickRate, true));

      // 訊號 4：按鍵間隔過於規律（巨集固定間隔連打）
      let keyTimes = [];
      const onKeyPattern = (e) => {
        if (e.repeat) return;
        const now = performance.now();
        keyTimes.push(now);
        if (keyTimes.length > 30) keyTimes.shift();
        if (keyTimes.length === 30) {
          const gaps = [];
          for (let i = 1; i < keyTimes.length; i++) gaps.push(keyTimes[i] - keyTimes[i - 1]);
          const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
          const variance = gaps.reduce((a, g) => a + (g - avg) ** 2, 0) / gaps.length;
          // 平均間隔很短且幾乎完全一致，才記分，避免誤判正常玩家。
          if (avg < 120 && Math.sqrt(variance) < 3) {
            log("key-pattern", 5, `按鍵間隔異常規律 avg=${Math.round(avg)}ms`);
            keyTimes = [];
          }
        }
      };
      document.addEventListener("keydown", onKeyPattern, true);
      cleanups.push(() => document.removeEventListener("keydown", onKeyPattern, true));

      // 訊號 5：頁面被注入不明 script（Tampermonkey 等工具常見痕跡）
      // 只記錄「載入完成後新增、且不是本站網域」的 script，不攔截、不刪除。
      const knownScripts = new Set(
        [...document.querySelectorAll("script[src]")].map((s) => s.src),
      );
      const observer = new MutationObserver((mutations) => {
        for (const m of mutations) {
          for (const node of m.addedNodes) {
            if (node.nodeName !== "SCRIPT") continue;
            const src = node.src || "";
            if (src && !knownScripts.has(src) && !src.startsWith(location.origin)) {
              log("injected-script", 6, src.slice(0, 120));
            } else if (!src && (node.textContent || "").length > 200) {
              log("injected-inline-script", 4, "載入後注入的大段 inline script");
            }
          }
        }
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
      cleanups.push(() => observer.disconnect());

      // 訊號 6：瀏覽器原生函式被竄改（外掛攔截計時器／網路請求的痕跡）
      const checkNative = () => {
        for (const [obj, name] of [[window, "setInterval"], [window, "setTimeout"], [window, "fetch"]]) {
          try {
            const src = Function.prototype.toString.call(obj[name]);
            if (!src.includes("[native code]")) log("tampered-native", 5, name);
          } catch {}
        }
      };
      const nativeTimer = setTimeout(checkNative, 5000);
      cleanups.push(() => clearTimeout(nativeTimer));

      return () => cleanups.forEach((fn) => fn());
    },
  },
};
