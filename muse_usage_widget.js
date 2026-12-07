// Muse 使用量ウィジェット（Scriptable用）
// GitHub非公開リポジトリの usage.json を読み取り専用トークンで取得して表示する。
// 設定：下の TOKEN に、muse-usage-widget 専用の読み取り専用トークンを貼る。

const TOKEN = "YOUR_READ_ONLY_TOKEN";;
const URL = "https://raw.githubusercontent.com/dgtlchika/muse-usage-widget/main/usage.json";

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
    const t = w.addText("Muse 使用量");
    t.textColor = Color.white();
    const e2 = w.addText("データ取得に失敗しました");
    e2.textColor = new Color("#ff6666");
    e2.font = Font.systemFont(11);
    Script.setWidget(w);
    Script.complete();
    return;
  }

  const remain = data.remaining_percent;
  const small = config.widgetFamily === "small";
  let color = new Color("#7ee787"); // 緑
  if (remain < 10) color = new Color("#ff6666"); // 赤
  else if (remain < 25) color = new Color("#ffd166"); // 黄

  const title = w.addText("Muse 残り利用枠");
  title.textColor = new Color("#aaaaaa");
  title.font = Font.systemFont(11);
  w.addSpacer(4);

  const pct = w.addText(remain + "%");
  pct.textColor = color;
  pct.font = Font.boldSystemFont(small ? 30 : 34);
  w.addSpacer(6);

  // 残量バー（小サイズは10マス、通常は17マス。空きマスはドットで崩れ防止）
  const cells = small ? 10 : 17;
  const filled = Math.round((remain / 100) * cells);
  const bar = w.addText("█".repeat(filled) + "·".repeat(cells - filled));
  bar.textColor = color;
  bar.font = Font.systemFont(10);
  w.addSpacer(6);

  const plan = w.addText(small
    ? (data.plan || "-") + "（使用 " + data.used_percent + "%）"
    : "プラン: " + (data.plan || "-") + "（使用 " + data.used_percent + "%）");
  plan.textColor = Color.white();
  plan.font = Font.systemFont(11);

  const reset = w.addText("リセット: " + data.reset_display);
  reset.textColor = Color.white();
  reset.font = Font.systemFont(11);

  // Grok Build（統合プール）の残り。古い usage.json には無いので存在チェック必須
  if (data.grok && typeof data.grok.remaining_percent === "number") {
    const gremain = data.grok.remaining_percent;
    let gcolor = new Color("#7ee787"); // 緑
    if (gremain < 10) gcolor = new Color("#ff6666"); // 赤
    else if (gremain < 25) gcolor = new Color("#ffd166"); // 黄
    w.addSpacer(6);
    const gline = w.addText(small
      ? "Grok 残り " + gremain + "%（〜" + data.grok.reset_display + "）"
      : "Grok 残り " + gremain + "%（使用 " + data.grok.used_percent + "%）");
    gline.textColor = gcolor;
    gline.font = Font.systemFont(11);
    if (!small) {
      const greset = w.addText("Grok リセット: " + data.grok.reset_display);
      greset.textColor = Color.white();
      greset.font = Font.systemFont(11);
    }
  }

  // ChatGPT（Codex）の残り。メインは週次枠、5時間枠はリセット行に併記
  if (data.chatgpt && typeof data.chatgpt.remaining_percent === "number") {
    const cremain = data.chatgpt.remaining_percent;
    let ccolor = new Color("#7ee787"); // 緑
    if (cremain < 10) ccolor = new Color("#ff6666"); // 赤
    else if (cremain < 25) ccolor = new Color("#ffd166"); // 黄
    w.addSpacer(6);
    const cline = w.addText(small
      ? "ChatGPT 残り " + cremain + "%（〜" + data.chatgpt.reset_display + "）"
      : "ChatGPT 残り " + cremain + "%（使用 " + data.chatgpt.used_percent + "%）");
    cline.textColor = ccolor;
    cline.font = Font.systemFont(11);
    if (!small) {
      let ctxt = "ChatGPT リセット: " + data.chatgpt.reset_display;
      if (data.chatgpt.session) ctxt += "（5h枠 残り" + data.chatgpt.session.remaining_percent + "%）";
      const creset = w.addText(ctxt);
      creset.textColor = Color.white();
      creset.font = Font.systemFont(11);
    }
  }

  // Claude の残り。メインは7日枠、5時間枠（セッション）はリセット行に併記
  if (data.claude && typeof data.claude.remaining_percent === "number") {
    const lremain = data.claude.remaining_percent;
    let lcolor = new Color("#7ee787"); // 緑
    if (lremain < 10) lcolor = new Color("#ff6666"); // 赤
    else if (lremain < 25) lcolor = new Color("#ffd166"); // 黄
    w.addSpacer(6);
    const lline = w.addText(small
      ? "Claude 残り " + lremain + "%（〜" + data.claude.reset_display + "）"
      : "Claude 残り " + lremain + "%（使用 " + data.claude.used_percent + "%）");
    lline.textColor = lcolor;
    lline.font = Font.systemFont(11);
    if (!small) {
      let ltxt = "Claude リセット: " + data.claude.reset_display;
      if (data.claude.session) ltxt += "（5h枠 残り" + data.claude.session.remaining_percent + "%）";
      const lreset = w.addText(ltxt);
      lreset.textColor = Color.white();
      lreset.font = Font.systemFont(11);
    }
  }

  const upd = w.addText("最終更新: " + data.updated_display);
  upd.textColor = new Color("#888888");
  upd.font = Font.systemFont(10);

  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);
  Script.setWidget(w);
  Script.complete();
}

await main();
