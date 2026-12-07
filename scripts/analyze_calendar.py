#!/usr/bin/env python3
"""컬처플로우 분석 단계(analyze) — 게시된 문화 일정과 품질 리포트를 실제로 열어 지표·경고를 계산하고,
허브·관리 화면이 읽는 public/data/admin/status.json 을 같은 실행에서 만든다.

핵심 사실 하나: public/data/calendar-items.json 은 "지금 열려 있는" 일정만 담는다
  (scripts/generate-performance-json.ts 가 종료일 < 오늘 인 항목과 겨울철 시즌 불일치 항목을 거른다).
그래서 전체 건수는 수집 실패와 무관하게 매일 오르내린다. 이 단계는 그 변화를 설명할 수 있는 값(종료 임박·날짜 없음·장르별)을 남긴다.

  python3 scripts/analyze_calendar.py            # public/data/culture_analysis.json · public/data/admin/status.json
  python3 scripts/analyze_calendar.py --check
  python3 scripts/analyze_calendar.py --commit   # CI 에서 스스로 커밋
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "public" / "data"
KST = timezone(timedelta(hours=9))
REGION_LABEL = {"seoul": "서울", "gyeonggi": "경기", "incheon": "인천", "busan": "부산", "daegu": "대구", "daejeon": "대전",
                "gwangju": "광주", "ulsan": "울산", "sejong": "세종", "gangwon": "강원", "chungbuk": "충북", "chungnam": "충남",
                "jeonbuk": "전북", "jeonnam": "전남", "gyeongbuk": "경북", "gyeongnam": "경남", "jeju": "제주"}


def load(rel, default=None):
    try:
        return json.loads((DATA / rel).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def parse_end(value):
    matches = re.findall(r"(\d{4})\.(\d{2})\.(\d{2})", str(value or ""))
    if not matches:
        return None
    y, m, d = matches[-1]
    try:
        return date(int(y), int(m), int(d))
    except ValueError:
        return None


def analyze_inventory():
    items = load("calendar-items.json")
    if not isinstance(items, list) or not items:
        raise RuntimeError("calendar-items.json 이 비어 있거나 목록이 아님")
    today = datetime.now(KST).date()
    ends = {i.get("id"): parse_end(i.get("date")) for i in items if isinstance(i, dict)}
    dated = [e for e in ends.values() if e]
    genres = Counter(str(i.get("genre") or "미상") for i in items)
    regions = Counter(str(i.get("region") or "미상") for i in items)
    return {
        "records": len(items),
        "dated": len(dated),
        "undated": len(items) - len(dated),
        "ending_today": sum(1 for e in dated if e == today),
        "ending_within_7d": sum(1 for e in dated if today <= e <= today + timedelta(days=7)),
        "ending_within_30d": sum(1 for e in dated if today <= e <= today + timedelta(days=30)),
        "past_but_published": sum(1 for e in dated if e < today),
        "open_run": sum(1 for i in items if i.get("openRun")),
        "by_genre": [{"key": k, "count": v} for k, v in genres.most_common(12)],
        "by_region": [{"key": REGION_LABEL.get(k, k), "count": v} for k, v in regions.most_common(12)],
        "duplicate_ids": len(items) - len({i.get("id") for i in items}),
        "duplicate_title_venue": len(items) - len({(i.get("title"), i.get("venue")) for i in items}),
        "missing_price": sum(1 for i in items if not i.get("price")),
        "missing_image": sum(1 for i in items if not i.get("image")),
        "missing_coords": sum(1 for i in items if not isinstance(i.get("lat"), (int, float))),
        "missing_address": sum(1 for i in items if not i.get("address")),
    }


def analyze_quality_report():
    report = load("data-integrity-report.json") or {}
    samples = report.get("samples") or {}
    warnings = {k: v for k, v in report.items()
                if k.endswith("Count") and k not in ("itemCount", "blockingIssueCount") and isinstance(v, int) and v > 0}
    note = {
        "unknownPriceCount": "가격 문자열에서 금액을 해석할 수 없음",
        "outOfSeasonCount": "계절과 맞지 않는 시즌 키워드(겨울철 물놀이 등)",
        "invalidDateCount": "일정 문자열에서 날짜를 추출할 수 없음",
        "bracketLocationMismatchCount": "제목의 지역 힌트와 장소·주소 불일치",
        "locationMismatchCount": "좌표와 주소 지역 불일치",
        "duplicateTimeCount": "같은 시간대 중복",
        "suspiciousFreePriceCount": "'무료' 표기가 의심스러운 항목",
    }
    items = [{"key": k, "count": v, "meaning": note.get(k, "품질 경고"),
              "samples": (samples.get(k[:-5]) or [])[:2]} for k, v in sorted(warnings.items(), key=lambda kv: -kv[1])]
    return {"status": report.get("status"), "checked_at": report.get("checkedAt"), "item_count": report.get("itemCount"),
            "blocking": report.get("blockingIssueCount"), "warnings": items, "warning_total": sum(warnings.values())}


def analyze_sources():
    health = load("scraper-health.json") or {}
    totals = health.get("totals") or {}
    sources = health.get("sources") or []
    biggest = sorted((s for s in sources if isinstance(s, dict)), key=lambda s: -(s.get("itemCount") or 0))[:6]
    return {"generated_at": health.get("generatedAt"), "totals": totals,
            "biggest": [{"key": s.get("key"), "label": s.get("label"), "count": s.get("itemCount"), "age_hours": s.get("ageHours")} for s in biggest],
            "stale_sources": [s.get("key") for s in sources if isinstance(s, dict) and s.get("freshness") not in (None, "fresh")]}


def analyze_pipeline():
    report = load("pipeline-error-report.json") or {}
    stability = load("service-stability-report.json") or {}
    return {"generated_at": report.get("generatedAt"), "run_id": report.get("runId"),
            "failures": report.get("failures") or [],
            "detail_coverage": report.get("detailCoverage") or [],
            "stability_status": stability.get("status") if isinstance(stability, dict) else None}


def build():
    now = datetime.now(timezone.utc)
    sections, errors = {}, []
    for name, fn in (("inventory", analyze_inventory), ("quality_report", analyze_quality_report),
                     ("sources", analyze_sources), ("pipeline", analyze_pipeline)):
        try:
            sections[name] = fn()
        except Exception as exc:
            errors.append({"section": name, "error": f"{type(exc).__name__}: {exc}"})
            sections[name] = {"error": f"{type(exc).__name__}: {exc}"}

    issues = []
    def warn(level, key, title, detail, count=None):
        issues.append({"severity": level, "key": key, "title": title, "detail": detail, "count": count})

    inv = sections["inventory"]
    if "error" not in inv:
        if inv["past_but_published"]:
            warn("low", "past", "종료일이 지난 일정이 게시되고 있어요", f"{inv['past_but_published']}건 — 생성 단계의 종료일 필터를 통과한 항목이에요.", inv["past_but_published"])
        if inv["duplicate_title_venue"]:
            warn("medium", "dup", "같은 제목·장소가 두 번 이상 있어요", f"{inv['duplicate_title_venue']}건 — 출처가 다른 같은 일정일 수 있어 화면에서 중복 노출됩니다.", inv["duplicate_title_venue"])
        if inv["missing_coords"]:
            warn("medium", "coords", "좌표가 없어 지도에 못 놓는 일정", f"{inv['missing_coords']}건 — 위치 검색·지도 화면에서 빠집니다.", inv["missing_coords"])
        if inv["undated"]:
            warn("low", "undated", "날짜를 읽을 수 없는 일정", f"{inv['undated']}건 — 상시·기간 미정 항목. 일정 목록에서 날짜 없이 표시됩니다.", inv["undated"])
    q = sections["quality_report"]
    if "error" not in q:
        if q.get("blocking"):
            warn("high", "blocking", "차단(blocking) 품질 문제가 있어요", f"{q['blocking']}건 — 파이프라인이 게시를 막아야 하는 항목입니다.", q["blocking"])
        if q.get("warning_total"):
            warn("medium", "quality", "품질 경고가 남아 있어요", ", ".join(f"{w['key'][:-5]} {w['count']}" for w in q["warnings"][:4]), q["warning_total"])
    src = sections["sources"]
    if "error" not in src and src.get("generated_at"):
        try:
            age = (now - datetime.fromisoformat(str(src["generated_at"]).replace("Z", "+00:00"))).total_seconds() / 3600
            if age > 72:
                warn("medium", "health-stale", "수집기 상태 리포트가 오래됐어요", f"마지막 생성 {age/24:.0f}일 전 — 수집기 신선도를 이 값으로 판단할 수 없어요.")
        except ValueError:
            pass
    pipe = sections["pipeline"]
    if "error" not in pipe and pipe.get("failures"):
        warn("medium", "pipeline", "최근 파이프라인 실패가 기록돼 있어요", ", ".join(f"{f.get('source')}:{f.get('kind')}" for f in pipe["failures"][:4]), len(pipe["failures"]))
    for e in errors:
        warn("high", "section-" + e["section"], f"{e['section']} 분석을 계산하지 못했어요", e["error"])

    return {"schema": "lets_culture_analysis_v1", "generated_at": now.isoformat(), "ok": not errors,
            "metrics_count": sum(1 for s in sections.values() if isinstance(s, dict) and "error" not in s),
            "sections": sections, "quality": {"issue_count": len(issues), "issues": issues}}


def build_status(analysis, obs):
    now = datetime.now(timezone.utc)
    inv = analysis["sections"]["inventory"]
    q = analysis["sections"]["quality_report"]
    sev = {"high": 0, "medium": 0, "low": 0}
    for i in analysis["quality"]["issues"]:
        sev[i["severity"]] += 1
    datasets = []
    for spec in (("calendar", "문화 일정(게시본)", "calendar-items.json"),
                 ("report", "품질 리포트", "data-integrity-report.json"),
                 ("sources", "수집기 상태", "scraper-health.json"),
                 ("venues", "장소 원장", "venue-master.json")):
        path = DATA / spec[2]
        rows = None
        if path.exists():
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                if isinstance(data, list):
                    rows = len(data)
                elif isinstance(data, dict):
                    rows = data.get("itemCount") or (len(data.get("venues") or data.get("items") or data) if isinstance(data, dict) else None)
            except (OSError, ValueError):
                rows = None
        datasets.append({"id": spec[0], "label": spec[1], "paths": spec[2], "files": 1 if path.exists() else 0,
                         "bytes": path.stat().st_size if path.exists() else 0, "records": rows,
                         "last_at": datetime.fromtimestamp(path.stat().st_mtime, timezone.utc).isoformat() if path.exists() else None, "stale": None})
    stages = obs.get("stages") or {}
    moment = now.isoformat(timespec="seconds")
    return {
        "schema": "lets_service_admin_status_v1", "service_id": "culture", "service_name": "컬처플로우",
        "repo": "pyw31337/culture", "generated_at": moment, "build": {"id": obs.get("run_id") or "local", "built_at": moment},
        "overall": {"level": "ok" if not (sev["high"] or sev["medium"]) else "attn", **sev},
        "kpis": [
            {"key": "records", "label": "게시 일정", "value": inv.get("records"), "unit": "건"},
            {"key": "week", "label": "7일 내 종료", "value": inv.get("ending_within_7d"), "unit": "건"},
            {"key": "month", "label": "30일 내 종료", "value": inv.get("ending_within_30d"), "unit": "건"},
            {"key": "quality", "label": "품질 경고", "value": q.get("warning_total"), "unit": "건"},
            {"key": "dup", "label": "중복 의심", "value": inv.get("duplicate_title_venue"), "unit": "건"},
        ],
        "datasets": datasets,
        "checks": [
            {"id": "calendar", "label": "게시 일정을 열어 셈", "ok": bool(inv.get("records")), "detail": f"{inv.get('records')}건 · 날짜 없음 {inv.get('undated')} · 종료 지난 {inv.get('past_but_published')}"},
            {"id": "quality", "label": "품질 리포트", "ok": not q.get("blocking"), "detail": f"차단 {q.get('blocking')} · 경고 {q.get('warning_total')}"},
            {"id": "analyze", "label": "분석 단계", "ok": analysis["ok"], "detail": f"지표 {analysis['metrics_count']}묶음 · 경고 {analysis['quality']['issue_count']}건"},
            {"id": "obs", "label": "관측 원장", "ok": obs.get("schema") == "lets_observability_v1", "detail": f"run_id={obs.get('run_id') or '없음'}"},
        ],
        "coverage": [],
        "pipeline": {"stages": stages, "last_success_at": obs.get("observed_at"), "observed_at": obs.get("observed_at"),
                     "run_id": obs.get("run_id"), "counts": obs.get("counts")},
        "workflow_filter": "Daily Data Update",
        "issues": list(analysis["quality"]["issues"]),
        "links": {"site": "https://pyw31337.github.io/culture/", "repo": "https://github.com/pyw31337/culture",
                  "actions": "https://github.com/pyw31337/culture/actions", "issues": "https://github.com/pyw31337/culture/issues"},
        "hub": {"observability_url": "https://pyw31337.github.io/culture/data/observability/latest.json",
                "status_url": "https://pyw31337.github.io/culture/data/admin/status.json",
                "admin_url": "https://pyw31337.github.io/culture/admin/", "hub_url": "https://pyw31337.github.io/lets/"},
        "analysis": {"schema": analysis["schema"], "generated_at": analysis["generated_at"],
                     "metrics_count": analysis["metrics_count"], "quality_issue_count": analysis["quality"]["issue_count"]},
    }


def commit(paths, message):
    try:
        subprocess.run(["git", "config", "user.name", "github-actions[bot]"], cwd=ROOT, check=False)
        subprocess.run(["git", "config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"], cwd=ROOT, check=False)
        subprocess.run(["git", "add", "--", *paths], cwd=ROOT, check=True)
        if subprocess.run(["git", "diff", "--cached", "--quiet"], cwd=ROOT).returncode == 0:
            print("커밋할 변경 없음")
            return True
        subprocess.run(["git", "commit", "-q", "-m", message], cwd=ROOT, check=True)
        for attempt in range(1, 4):
            push = subprocess.run(["git", "push", "origin", "HEAD:main"], cwd=ROOT, capture_output=True, text=True)
            if push.returncode == 0:
                print(f"푸시 완료(시도 {attempt})")
                return True
            subprocess.run(["git", "pull", "--rebase", "--autostash", "-q", "origin", "main"], cwd=ROOT, capture_output=True, text=True)
        print("::warning::분석·관리 상태 파일을 푸시하지 못했어요(다음 실행에서 다시 시도합니다)")
        return False
    except (OSError, subprocess.SubprocessError) as exc:
        print(f"::warning::커밋 중 오류: {type(exc).__name__}: {exc}")
        return False


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--commit", action="store_true")
    args = ap.parse_args(argv)
    analysis = build()
    obs = load("observability/latest.json") or {}
    inv, q = analysis["sections"]["inventory"], analysis["sections"]["quality_report"]
    print(f"컬처플로우 분석: 게시 일정 {inv.get('records')}건(날짜 없음 {inv.get('undated')}, 7일 내 종료 {inv.get('ending_within_7d')})"
          f" · 품질 경고 {q.get('warning_total')}건(차단 {q.get('blocking')}) · 중복 의심 {inv.get('duplicate_title_venue')}건"
          f" · 분석 경고 {analysis['quality']['issue_count']}건")
    for i in analysis["quality"]["issues"]:
        print(f"  [{i['severity']}] {i['title']} — {i['detail']}")
    if args.check:
        return 0 if analysis["ok"] else 1
    (DATA / "culture_analysis.json").write_text(json.dumps(analysis, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    admin = DATA / "admin"
    admin.mkdir(parents=True, exist_ok=True)
    (admin / "status.json").write_text(json.dumps(build_status(analysis, obs), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    if args.commit:
        commit(["public/data/culture_analysis.json", "public/data/admin/status.json"],
               "chore(data): 컬처플로우 분석·관리 상태 갱신 [skip ci]")
    return 0 if analysis["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
