// 使用量ウィジェット（Scriptable用）
// GitHub非公開リポジトリの usage.json を読み取り専用トークンで取得して表示する。
// 4サービス（Muse／Grok／ChatGPT／Claude）を同じ格のブロックで均等に表示する。
// 設定：下の TOKEN に、muse-usage-widget 専用の読み取り専用トークンを貼る。

const TOKEN = "YOUR_READ_ONLY_TOKEN";;
const URL = "https://raw.githubusercontent.com/dgtlchika/muse-usage-widget/main/usage.json";

// 残り％に応じた色（緑／黄＝25%未満／赤＝10%未満）
function colorFor(remain) {
  if (typeof remain !== "number") return new Color("#888888"); // 灰
  if (remain < 10) return new Color("#ff6666"); // 赤
  if (remain < 25) return new Color("#ffd166"); // 黄
  return new Color("#7ee787"); // 緑
}

// 残量バー（空きマスはドットで崩れ防止）
function barText(remain, cells) {
  if (typeof remain !== "number") return "·".repeat(cells);
  const filled = Math.round((remain / 100) * cells);
  return "█".repeat(filled) + "·".repeat(cells - filled);
}

// 1サービス分のブロック（名前＋残り％／バー／リセット／5h枠）を縦スタックで追加する。
// compact=true のときは中サイズのグリッド用にフォントとバーを小さくする。
function addBlock(parent, svc, compact) {
  const sec = svc.sec;
  const remain = sec ? sec.remaining_percent : null;
  const color = colorFor(remain);

  const col = parent.addStack();
  col.layoutVertically();

  // 1行目：サービス名（＋プラン）と残り％を同じ大きさで並べる
  const head = col.addStack();
  head.layoutHorizontally();
  head.bottomAlignContent();
  const nm = head.addText(svc.name + (svc.plan ? "（" + svc.plan + "）" : ""));
  nm.textColor = Color.white();
  nm.font = Font.semiboldSystemFont(compact ? 11 : 12);
  head.addSpacer();
  const pc = head.addText(typeof remain === "number" ? remain + "%" : "—");
  pc.textColor = color;
  pc.font = Font.boldSystemFont(compact ? 17 : 21);
  col.addSpacer(2);

  // 2行目：残量バー
  const bar = col.addText(barText(remain, compact ? 14 : 30));
  bar.textColor = color;
  bar.font = Font.systemFont(9);
  col.addSpacer(2);

  // 3行目：リセット時刻と使用％
  const info = col.addText(sec
    ? "リセット: " + sec.reset_display + "（使用 " + sec.used_percent + "%）"
    : "リセット: —");
  info.textColor = new Color("#cccccc");
  info.font = Font.systemFont(compact ? 9 : 10);

  // 4行目：5時間枠があるサービスだけ小さく併記
  if (sec && sec.session && typeof sec.session.remaining_percent === "number") {
    const s = col.addText("5h枠 残り " + sec.session.remaining_percent + "%（〜" + sec.session.reset_display + "）");
    s.textColor = new Color("#999999");
    s.font = Font.systemFont(compact ? 9 : 10);
  }
  return col;
}

async function main() {
  const w = new ListWidget();
  w.backgroundColor = new Color("#111111");

  let data = null;
  try {
    const req = new Request(URL);
    req.headers = {
      "Authorization": "Bearer " + TOKEN,
      "Accept": "application/vnd.github.raw+json",
    };
    data = await req.loadJSON();
  } catch (e) {
    const t = w.addText("使用量");
    t.textColor = Color.white();
    const e2 = w.addText("データ取得に失敗しました");
    e2.textColor = new Color("#ff6666");
    e2.font = Font.systemFont(11);
    Script.setWidget(w);
    Script.complete();
    return;
  }

  // 表示するサービスを順番に組み立てる。セクションが無い／壊れているものは
  // 残り％が数値でないブロック（「—」表示）として扱い、古い usage.json でも壊れない。
  const services = [];
  if (typeof data.remaining_percent === "number" || data.reset_display) {
    services.push({
      name: "Muse",
      plan: data.plan || null,
      sec: {
        used_percent: data.used_percent,
        remaining_percent: data.remaining_percent,
        reset_display: data.reset_display,
      },
    });
  }
  if (data.grok) services.push({ name: "Grok", plan: null, sec: data.grok });
  if (data.chatgpt) services.push({ name: "ChatGPT", plan: data.chatgpt.plan || null, sec: data.chatgpt });
  if (data.claude) services.push({ name: "Claude", plan: data.claude.plan || null, sec: data.claude });

  const family = config.widgetFamily;

  if (family === "small") {
    // 小サイズ：1サービス1行の均等リスト
    for (let i = 0; i < services.length; i++) {
      const svc = services[i];
      const remain = svc.sec ? svc.sec.remaining_percent : null;
      const line = w.addText(typeof remain === "number"
        ? svc.name + " 残り " + remain + "%（〜" + svc.sec.reset_display + "）"
        : svc.name + " 残り —");
      line.textColor = colorFor(remain);
      line.font = Font.systemFont(11);
      if (i < services.length - 1) w.addSpacer(4);
    }
  } else if (family === "medium") {
    // 中サイズ：2列×2行のグリッドに同じブロックを並べる
    for (let r = 0; r < services.length; r += 2) {
      const row = w.addStack();
      row.layoutHorizontally();
      addBlock(row, services[r], true);
      if (services[r + 1]) {
        row.addSpacer(14);
        addBlock(row, services[r + 1], true);
      }
      if (r + 2 < services.length) w.addSpacer(8);
    }
  } else {
    // 大サイズ（既定）：同じブロックを縦に均等に並べる
    for (let i = 0; i < services.length; i++) {
      addBlock(w, services[i], false);
      if (i < services.length - 1) w.addSpacer(9);
    }
  }

  if (data.updated_display) {
    w.addSpacer(6);
    const upd = w.addText("最終更新: " + data.updated_display);
    upd.textColor = new Color("#888888");
    upd.font = Font.systemFont(10);
  }

  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);
  Script.setWidget(w);
  Script.complete();
}

await main();
