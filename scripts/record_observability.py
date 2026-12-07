#!/usr/bin/env python3
"""컬처플로우 실행 관측 원장 — 게시된 일정·품질 리포트를 세고, 분석 단계(scripts/analyze_calendar.py)의 지표와
품질 경고를 같은 원장에 담는다. 관리 화면·허브가 읽는 public/data/admin/status.json 도 함께 갱신한다.

건수 변화는 수집 실패와 무관하게 매일 오르내린다(게시본은 종료된 일정을 거른다). 그래서 증분·감소를 원장에 남긴다.
"""
import hashlib
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import analyze_calendar  # noqa: E402

now = datetime.now(timezone.utc)
DATA = ROOT / "public" / "data"
source = DATA / "calendar-items.json"
report = DATA / "data-integrity-report.json"
out = DATA / "observability" / "latest.json"

items = json.loads(source.read_text(encoding="utf-8"))
quality = json.loads(report.read_text(encoding="utf-8")) if report.exists() else {}
if not isinstance(items, list) or not items:
    raise RuntimeError("culture calendar has no records")

previous = {}
try:
    previous = json.loads(out.read_text(encoding="utf-8"))
except (OSError, ValueError):
    pass
prev_records = (previous.get("counts") or {}).get("records")

warning_counts = {
    key: value
    for key, value in quality.items()
    if key.endswith("Count") and key not in {"itemCount", "blockingIssueCount"}
    and type(value) is int and value > 0
}
blocking_count = quality.get("blockingIssueCount")
quality_stage = {
    "status": "success" if quality.get("status") in {"ok", "success"} else "degraded",
    "quality_issue_count": (blocking_count + sum(warning_counts.values())) if type(blocking_count) is int else None,
    "blocking_issue_count": blocking_count,
    "warning_counts": warning_counts,
    "checked_at": quality.get("checkedAt"),
    "checked_item_count": quality.get("itemCount"),
}

try:
    analysis = analyze_calendar.build()
    analysis_status = "success" if analysis["ok"] else "degraded"
    analysis_error = None
except Exception as exc:
    analysis = None
    analysis_status = "failed"
    analysis_error = f"{type(exc).__name__}: {exc}"

decline = (prev_records - len(items)) if isinstance(prev_records, int) else None
counts = {
    "records": len(items),
    "increment": max(0, len(items) - prev_records) if isinstance(prev_records, int) else None,
    "decline": max(0, decline) if isinstance(decline, int) else None,
    "previous_records": prev_records,
    "undated": None if not analysis else (analysis["sections"].get("inventory") or {}).get("undated"),
    "ending_within_7d": None if not analysis else (analysis["sections"].get("inventory") or {}).get("ending_within_7d"),
    "duplicate_title_venue": None if not analysis else (analysis["sections"].get("inventory") or {}).get("duplicate_title_venue"),
    "quality_warnings": sum(warning_counts.values()),
    "analysis_issues": None if not analysis else analysis["quality"]["issue_count"],
}

payload = {
    "schema": "lets_observability_v1",
    "run_id": f"culture-{now.strftime('%Y%m%dT%H%M%SZ')}",
    "observed_at": now.isoformat(),
    "service_id": "culture",
    "source": "persisted_culture_calendar+analysis",
    "stages": {
        "collect": {"status": "success", "ok": len(items), "artifact": True},
        "analyze": {"status": analysis_status, "ok": len(items) if analysis else None,
                    "metrics": None if not analysis else analysis["metrics_count"],
                    "quality_issue_count": None if not analysis else analysis["quality"]["issue_count"],
                    "detail": analysis_error or "일정 구성·품질 리포트·수집기·파이프라인 분석"},
        "quality": quality_stage,
        "publish": {"status": "success", "artifact": True},
    },
    "counts": counts,
    "artifacts": {"calendar": hashlib.sha256(source.read_bytes()).hexdigest()},
    "analysis": None if analysis is None else {
        "schema": analysis["schema"], "generated_at": analysis["generated_at"],
        "metrics_count": analysis["metrics_count"], "quality": analysis["quality"],
        "sections": analysis["sections"],
    },
    "note": "게시본은 종료된 일정을 거르므로 건수 변화가 곧 수집 손실은 아니다(decline 필드 참고).",
}
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

if analysis:
    (DATA / "culture_analysis.json").write_text(json.dumps(analysis, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    admin = DATA / "admin"
    admin.mkdir(parents=True, exist_ok=True)
    (admin / "status.json").write_text(json.dumps(analyze_calendar.build_status(analysis, payload), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Culture analysis: {analysis['metrics_count']} metric groups · {analysis['quality']['issue_count']} warnings"
          f" · undated {counts['undated']} · dup {counts['duplicate_title_venue']}")
    if os.environ.get("GITHUB_ACTIONS") == "true" or "--commit" in sys.argv:
        analyze_calendar.commit(["public/data/culture_analysis.json", "public/data/admin/status.json"],
                                "chore(data): 컬처플로우 분석·관리 상태 갱신 [skip ci]")
else:
    print(f"Culture analysis failed: {analysis_error}")

change = f"{prev_records} → {len(items)}" if isinstance(prev_records, int) else f"{len(items)}(이전 값 없음)"
print(f"Culture records observed: {len(items)} ({change})")
