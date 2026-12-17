"""기획 비서가 올린 성과 분석 노트를 텔레그램으로 알린다 (analysis-report.yml이 부름).

    python scripts/analysis_report.py <이전 커밋> <새 커밋> [--dry]   # --dry: 보내지 않고 보여 주기만

새로 생긴 data/analysis/*.md마다 '한 줄 요약'과 '고칠 점'을 보내고,
data/lessons.md·data/dev_requests.md에 새로 생긴 줄도 함께 보낸다. 토큰은 출력하지 않는다.
"""
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from telegram_bot import ROOT, Bot, env  # noqa: E402

LIMIT = 3800   # 텔레그램 한 메시지 4096자 제한보다 조금 작게


def git(*a):
    return subprocess.run(["git", *a], cwd=ROOT, capture_output=True, text=True).stdout


def section(text, title):
    m = re.search(rf"^## {re.escape(title)}\s*\n(.*?)(?=^## |\Z)", text, re.S | re.M)
    return m.group(1).strip() if m else ""


def rng_of(before, after):
    """푸시 전후 커밋 범위. 새 브랜치라 이전 커밋이 0000…이면 None."""
    return f"{before}..{after}" if before and set(before) - {"0"} else None


def added_lines(before, after, path, pat):
    """두 커밋 사이에 그 파일에 새로 생긴 줄 중 pat에 맞는 것 (설명 문구는 빼고 실제 항목만)."""
    rng = rng_of(before, after)
    out = git("diff", "-U0", rng, "--", path) if rng else git("show", "-U0", "--format=", after, "--", path)
    lines = [ln[1:].strip() for ln in out.splitlines() if ln.startswith("+") and not ln.startswith("+++")]
    return [ln for ln in lines if re.match(pat, ln)]


def main(before, after, dry=False):
    rng = rng_of(before, after)
    names = git("diff", "--name-only", "--diff-filter=A", rng, "--", "data/analysis/").split() if rng else \
        git("show", "--name-only", "--diff-filter=A", "--format=", after, "--", "data/analysis/").split()
    msgs = []
    for n in sorted(names):
        f = ROOT / n
        if not f.exists() or not n.endswith(".md"):
            continue
        text = f.read_text(encoding="utf-8")
        title = (text.splitlines() or [n])[0].lstrip("# ").strip()
        nums = next((ln[2:] for ln in text.splitlines() if ln.startswith("- 3일 숫자:")), "")
        parts = [f"🧠 {title}"]
        if nums:
            parts.append(nums.replace("3일 숫자:", "3일:").strip())
        one = section(text, "한 줄 요약")
        if one:
            parts.append(f"요약: {one}")
        fix = section(text, "고칠 점")
        if fix:
            parts.append("고칠 점\n" + fix)
        again = section(text, "다시 만들 후보")
        if again and "없" not in again[:10]:
            parts.append("다시 만들 후보\n" + again)
        msgs.append("\n\n".join(parts))
    lessons = added_lines(before, after, "data/lessons.md", r"- \[(가설|규칙)\]")
    if lessons:
        msgs.append("📚 새로 쌓인 교훈 (다음 기획부터 반영)\n" + "\n".join(lessons))
    dev = added_lines(before, after, "data/dev_requests.md", r"- 20\d\d-")
    if dev:
        msgs.append("🛠 코드를 바꿔야 하는 개선 요청 (Claude에게 맡겨 주세요)\n" + "\n".join(dev))
    if not msgs:
        print("새 분석 노트 없음")
        return
    if dry:
        print("\n\n----\n\n".join(m[:LIMIT] for m in msgs))
        return
    bot = Bot()
    cid = env("TELEGRAM_CHAT_ID")
    for m in msgs:
        bot.call("sendMessage", {"chat_id": cid, "text": m[:LIMIT], "disable_web_page_preview": "true"})
        print("보냄:", m.splitlines()[0])


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2], dry="--dry" in sys.argv)
