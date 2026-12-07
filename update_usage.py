#!/usr/bin/env python3
"""Muse の使用量を取得して usage.json を生成する。
取得・解析に失敗した場合はファイルを更新しない（前回値を保持する）。
Grok Build の使用量も併せて取得し、grok キーに格納する。
Grok の取得に失敗した場合は前回の grok 値を保持する（Muse 側は通常どおり更新）。
ChatGPT（Codex）の使用量は wham/usage API から取得し、chatgpt キーに格納する。
Claude の使用量は krp-linux 上の Claude Code OAuth 資格情報で oauth/usage API から
取得し、claude キーに格納する（トークンは krp-linux の外へ出さない）。
chatgpt / claude の取得に失敗した場合は前回の値を保持する。"""
import json, re, subprocess, sys
from datetime import datetime, timezone, timedelta
from pathlib import Path

OUT = Path(__file__).parent / "usage.json"
JST = timezone(timedelta(hours=9))
GROK_AUTH = Path.home() / ".grok" / "auth.json"
GROK_BILLING_URL = "https://cli-chat-proxy.grok.com/v1/billing?format=credits"
CODEX_AUTH = Path.home() / ".codex" / "auth.json"
CHATGPT_USAGE_URL = "https://chatgpt.com/backend-api/wham/usage"
KRP_LINUX_SSH = [
    "ssh", "-i", "/home/hatch/.ssh/id_ed25519", "-o", "IdentitiesOnly=yes",
    "-o", "UserKnownHostsFile=/home/hatch/.ssh/known_hosts",
    "-o", "ConnectTimeout=20", "-o", "BatchMode=yes",
    "-o", "ProxyCommand=python3 /home/hatch/workspace/tools/ts_proxy_connect.py %h %p",
    "krp@100.89.254.117", "python3", "-",
]
# krp-linux 上で実行し、そのマシンの Claude Code OAuth トークンで usage API を叩く。
# 戻り値は利用率とリセット時刻のみ（トークン自体はマシンの外へ出ない）。
CLAUDE_REMOTE_SCRIPT = """
import json, os, subprocess
d = json.load(open(os.path.expanduser("~/.claude/.credentials.json")))
o = d["claudeAiOauth"]
r = subprocess.run(["curl", "-s", "--max-time", "30",
                    "-H", "Authorization: Bearer " + o["accessToken"],
                    "-H", "anthropic-beta: oauth-2025-04-20",
                    "https://api.anthropic.com/api/oauth/usage"],
                   capture_output=True, text=True, timeout=40)
u = json.loads(r.stdout)
out = {"plan": o.get("subscriptionType", "")}
for src, dst in (("five_hour", "session"), ("seven_day", "weekly")):
    w = u.get(src) or {}
    out[dst] = {"utilization": w.get("utilization"), "resets_at": w.get("resets_at")}
print(json.dumps(out))
"""

def _section(used: float, reset_dt: datetime) -> dict:
    used_i = int(round(float(used)))
    return {
        "used_percent": used_i,
        "remaining_percent": 100 - used_i,
        "reset_at": reset_dt.isoformat(),
        "reset_display": reset_dt.strftime("%m/%d %H:%M"),
    }

def fetch_chatgpt() -> dict | None:
    """ChatGPT（Codex）の使用量を wham/usage API から取得する。
    ~/.codex/auth.json のアクセストークンで認証する。トークンは出力しない。
    メイン値は週次（secondary）ウィンドウ、session に5時間（primary）ウィンドウを格納。
    失敗したら None を返す。"""
    try:
        auth = json.loads(CODEX_AUTH.read_text())
        tok = auth["tokens"]["access_token"]
        acct = auth["tokens"].get("account_id", "")
        r = subprocess.run(
            ["curl", "-s", "--max-time", "30",
             "-H", f"Authorization: Bearer {tok}",
             "-H", f"ChatGPT-Account-Id: {acct}", CHATGPT_USAGE_URL],
            capture_output=True, text=True, timeout=40)
        body = json.loads(r.stdout)
        rl = body["rate_limit"]
        sec = rl["secondary_window"]
        data = _section(sec["used_percent"],
                        datetime.fromtimestamp(sec["reset_at"], JST))
        pri = rl["primary_window"]
        data["session"] = _section(pri["used_percent"],
                                   datetime.fromtimestamp(pri["reset_at"], JST))
        data["plan"] = body.get("plan_type", "")
        return data
    except Exception as e:
        print("chatgpt fetch failed:", type(e).__name__, file=sys.stderr)
        return None

def fetch_claude() -> dict | None:
    """Claude の使用量を krp-linux 経由で oauth/usage API から取得する。
    トークンは krp-linux 上でのみ使い、このマシンには利用率とリセット時刻だけが返る。
    メイン値は7日ウィンドウ、session に5時間ウィンドウを格納。
    失敗したら None を返す。"""
    try:
        r = subprocess.run(KRP_LINUX_SSH, input=CLAUDE_REMOTE_SCRIPT,
                           capture_output=True, text=True, timeout=90)
        u = json.loads(r.stdout)
        data = _section(u["weekly"]["utilization"],
                        datetime.fromisoformat(u["weekly"]["resets_at"]).astimezone(JST))
        data["session"] = _section(
            u["session"]["utilization"],
            datetime.fromisoformat(u["session"]["resets_at"]).astimezone(JST))
        data["plan"] = u.get("plan", "")
        return data
    except Exception as e:
        print("claude fetch failed:", type(e).__name__, file=sys.stderr)
        return None

def fetch_grok() -> dict | None:
    """Grok Build（統合プール）の使用量を billing API から取得する。
    ~/.grok/auth.json のキーで認証する。キーは標準出力・ファイルへ出さない。
    失敗したら None を返す。"""
    try:
        auth = json.loads(GROK_AUTH.read_text())
        entry = next(iter(auth.values()))
        key = entry["key"]
        r = subprocess.run(
            ["curl", "-s", "--max-time", "30",
             "-H", f"Authorization: Bearer {key}", GROK_BILLING_URL],
            capture_output=True, text=True, timeout=40)
        cfg = json.loads(r.stdout)["config"]
        used = int(round(float(cfg["creditUsagePercent"])))
        end = datetime.fromisoformat(cfg["billingPeriodEnd"]).astimezone(JST)
        return {
            "used_percent": used,
            "remaining_percent": 100 - used,
            "reset_at": end.isoformat(),
            "reset_display": end.strftime("%m/%d %H:%M"),
        }
    except Exception as e:
        print("grok fetch failed:", type(e).__name__, file=sys.stderr)
        return None

def main() -> int:
    r = subprocess.run(["subscription-status", "status"], capture_output=True, text=True, timeout=60)
    text = r.stdout or ""
    m_pct = re.search(r"Usage:\s*(\d+)%\s*of weekly limit", text)
    m_reset = re.search(r"Weekly limit resets\s+(\w+ \d+) at (\d+):(\d+) (AM|PM) JST", text)
    m_plan = re.search(r"on the (\w+) subscription", text)
    if not (m_pct and m_reset):
        print("parse failed:", text[:200], file=sys.stderr)
        return 1
    used = int(m_pct.group(1))
    now = datetime.now(JST)
    mon = datetime.strptime(m_reset.group(1), "%b %d").replace(year=now.year)
    hh = int(m_reset.group(2)) % 12 + (12 if m_reset.group(4) == "PM" else 0)
    reset = mon.replace(hour=hh, minute=int(m_reset.group(3)), tzinfo=JST)
    if reset < now - timedelta(days=1):
        reset = reset.replace(year=now.year + 1)
    data = {
        "plan": m_plan.group(1) if m_plan else "",
        "used_percent": used,
        "remaining_percent": 100 - used,
        "reset_at": reset.isoformat(),
        "reset_display": reset.strftime("%m/%d %H:%M"),
        "updated_at": now.isoformat(),
        "updated_display": now.strftime("%m/%d %H:%M"),
    }
    prev = {}
    try:
        prev = json.loads(OUT.read_text())
    except Exception:
        pass
    for key, fetched in (("grok", fetch_grok()),
                         ("chatgpt", fetch_chatgpt()),
                         ("claude", fetch_claude())):
        if fetched is None and isinstance(prev.get(key), dict):
            fetched = prev[key]
        if fetched is not None:
            data[key] = fetched
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2))
    print(json.dumps(data, ensure_ascii=False))
    return 0

if __name__ == "__main__":
    sys.exit(main())
