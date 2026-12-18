"""data/ 기록을 claude/daily-briefs 브랜치에 올린다. 다른 작업이 먼저 올렸으면 받아서 합친 뒤 다시 올린다.

    python3 scripts/git_sync.py "커밋 메시지"     # data/ 바뀐 것을 커밋하고 올리기
    python3 scripts/git_sync.py --pull             # 최신 기록 받기

'텔레그램 승인 확인'(한 시간마다)과 '텔레그램 실시간 듣기'(버튼에 바로 답함)가 같은 기록 파일을 고칠 수 있어서,
같은 파일을 동시에 고쳐 충돌하면 버리지 않고 합친다:
  - JSON: 항목을 모두 남긴다. 같은 항목을 양쪽이 고쳤으면 'at'(기록 시각)이 늦은 쪽, 시각이 없으면 이쪽 것.
  - 글 파일(feedback.md 등): 먼저 올라간 내용에 이쪽에서 새로 붙인 줄을 덧붙인다.
"""
import json
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BRANCH = "claude/daily-briefs"
BOT = ["-c", "user.name=github-actions[bot]", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com"]


def git(*args, check=True):
    r = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True)
    if check and r.returncode:
        raise RuntimeError(f"git {' '.join(args)} 실패: {(r.stderr or r.stdout).strip()[:300]}")
    return r


def _newer(a, b):
    """같은 항목을 양쪽이 고쳤을 때 남길 것: 기록 시각(at)이 늦은 쪽, 같거나 없으면 b(이쪽)."""
    if isinstance(a, dict) and isinstance(b, dict):
        if a.get("at") and b.get("at"):
            return a if str(a["at"]) > str(b["at"]) else b
        return {**a, **b}
    return b


def merge_json(theirs, mine):
    if isinstance(theirs, dict) and isinstance(mine, dict):
        out = dict(theirs)
        for k, v in mine.items():
            out[k] = _newer(theirs[k], v) if k in theirs else v
        return out
    if isinstance(theirs, list) and isinstance(mine, list):
        return theirs + [x for x in mine if x not in theirs]
    return mine


def merge_text(theirs, mine):
    have = set(theirs.splitlines())
    extra = [ln for ln in mine.splitlines() if ln.strip() and ln not in have]
    if not extra:
        return theirs
    return theirs.rstrip("\n") + "\n" + "\n".join(extra) + "\n"


def _resolve():
    """rebase 도중 충돌한 파일을 합친다. 합칠 수 없으면 False."""
    files = [f for f in git("diff", "--name-only", "--diff-filter=U").stdout.split("\n") if f]
    for f in files:
        theirs = git("show", f":2:{f}", check=False)   # rebase 중 :2 = 먼저 올라간 쪽
        mine = git("show", f":3:{f}", check=False)     # :3 = 이쪽 커밋
        if theirs.returncode or mine.returncode:        # 한쪽에서 지운 파일: 남아 있는 쪽을 쓴다
            text = mine.stdout if not mine.returncode else theirs.stdout
        elif f.endswith(".json"):
            try:
                text = json.dumps(merge_json(json.loads(theirs.stdout), json.loads(mine.stdout)),
                                  ensure_ascii=False, indent=1) + "\n"
            except json.JSONDecodeError:
                return False
        else:
            text = merge_text(theirs.stdout, mine.stdout)
        (ROOT / f).write_text(text, encoding="utf-8")
        git("add", f)
        print(f"충돌 합침: {f}")
    return True


def _rebasing():
    return any(Path(ROOT, git("rev-parse", "--git-path", p).stdout.strip()).exists() for p in ("rebase-merge", "rebase-apply"))


def pull():
    """최신 기록을 받는다 (이쪽에만 있는 커밋은 위에 다시 얹고, 충돌은 합친다). 실패해도 멈추지 않는다."""
    r = git(*BOT, "pull", "-q", "--rebase", "--autostash", "origin", BRANCH, check=False)   # 다시 얹을 때도 작성자 이름이 필요하다
    for _ in range(10):
        if not _rebasing() or not _resolve():
            break
        r = git(*BOT, "-c", "core.editor=true", "rebase", "--continue", check=False)
        if r.returncode and _rebasing() and not git("diff", "--name-only", "--diff-filter=U").stdout.strip():
            r = git(*BOT, "rebase", "--skip", check=False)   # 합치고 보니 먼저 올라간 것과 같아 얹을 게 없음
    if _rebasing():
        git("rebase", "--abort", check=False)
        print(f"최신 기록 받기 실패: {(r.stderr or r.stdout).strip()[:200]}", file=sys.stderr)
        return False
    if r.returncode:
        print(f"최신 기록 받기 실패: {(r.stderr or r.stdout).strip()[:200]}", file=sys.stderr)
    return r.returncode == 0


def unpushed():
    """아직 올리지 못한 이쪽 커밋 수 (앞서 올리기가 실패해 남은 것)."""
    r = git("rev-list", "--count", f"origin/{BRANCH}..HEAD", check=False)
    return int(r.stdout.strip() or 0) if r.returncode == 0 else 0


def sync(message="", paths=("data",)):
    """paths에서 바뀐 것을 커밋하고, 앞서 못 올린 커밋까지 함께 올린다. 올렸거나 올릴 게 없으면 True."""
    git("add", *paths)
    if git("diff", "--cached", "--quiet", check=False).returncode:
        git(*BOT, "commit", "-q", "-m", message or "기록")
    elif not unpushed():
        print("새 기록 없음")
        return True
    for i in range(4):
        if pull() and git("push", "-q", "origin", f"HEAD:{BRANCH}", check=False).returncode == 0:
            print(f"기록 올림: {message}")
            return True
        time.sleep(5 * (i + 1))
    print("기록 올리기 실패 (다음에 다시 올려요)", file=sys.stderr)
    return False


if __name__ == "__main__":
    if sys.argv[1:] == ["--pull"]:
        sys.exit(0 if pull() else 1)
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    sys.exit(0 if sync(sys.argv[1]) else 1)
