#!/usr/bin/env python3
"""Integrate CultureFlow performances (8,518), Tier-2 weekend outing cross-checks (62),
Metro live facilities (2,808), and KMA 3-day living-hub forecasts into regional analytics."""
from __future__ import annotations

import json
import sys
import tempfile
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

KST = timezone(timedelta(hours=9))
ROOT = Path(__file__).resolve().parents[1]
DEV_ROOT = ROOT.parent

INDOOR_HINTS = ("뮤지컬", "연극", "클래식", "공연", "전시", "미술관", "박물관", "영화", "실내", "도서관", "체험")
REGIONS = ("구로/서울", "파주", "김포", "수원")


def _load(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def main() -> int:
    perf_doc = _load(ROOT / "public" / "data" / "performances.json", [])
    perfs = perf_doc if isinstance(perf_doc, list) else (perf_doc.get("items") or [])
    outing_doc = _load(ROOT / "public" / "data" / "outing_crosscheck_summary.json", {})
    candidates = outing_doc.get("items") or []
    if not perfs or not candidates:
        print("공연 또는 교차검증 후보 원장이 없어 기존 나들이 분석을 보존합니다.", file=sys.stderr)
        return 2
    kma_doc = _load(DEV_ROOT / "cctv" / "data" / "kma_weekend_crosscheck.json", {})
    metro_doc = _load(DEV_ROOT / "metro" / "public" / "data" / "live_facilities_status.json", {})

    kma_regions = kma_doc.get("regions") or {}
    by_station = metro_doc.get("by_station") or {}

    perf_by_region = Counter(str(p.get("region") or "기타") for p in perfs)
    perf_by_genre = Counter(str(p.get("genre") or "기타") for p in perfs)

    region_guides: dict[str, dict[str, Any]] = {}
    for hub in REGIONS:
        prefix = "서울" if "서울" in hub else hub
        fc = kma_regions.get(hub) or {}
        daily = fc.get("daily") or []
        rain_alert = any(bool(d.get("precipitation_alert")) for d in daily) if daily else None
        rain_probs = [d["rain_prob_max_pct"] for d in daily if type(d.get("rain_prob_max_pct")) is int]
        max_rain = max(rain_probs, default=None)

        scored = []
        for item in candidates:
            region_label = str(item.get("region_label") or "")
            weather_grid = str(((item.get("weather_forecast") or {}).get("grid")) or "")
            if weather_grid != hub and prefix not in region_label:
                continue
            title = f"{item.get('title', '')} {item.get('category', '')} {item.get('kind', '')}"
            is_indoor = any(h in title for h in INDOOR_HINTS)
            elev = int(((item.get("nearest_metro") or {}).get("elevator_count_observed")) or 0)
            coord_ok = bool((item.get("validation") or {}).get("coordinate_verified_capital_area"))

            score = 50
            if coord_ok:
                score += 15
            if elev > 0:
                score += 10 + min(elev, 10)
            if item.get("is_free") is True:
                score += 10
            if rain_alert and is_indoor:
                score += 15
            elif rain_alert and not is_indoor:
                score -= 20

            scored.append({
                "source_key": (item.get("validation") or {}).get("source_key"),
                "title": item.get("title"),
                "category": item.get("category"),
                "venue": item.get("venue"),
                "is_indoor": is_indoor,
                "is_free": item.get("is_free"),
                "nearest_metro": (item.get("nearest_metro") or {}).get("station_name"),
                "elevator_count": elev,
                "recommendation_score": score,
                "url": item.get("url"),
            })

        scored.sort(key=lambda x: (-x["recommendation_score"], x["title"] or ""))
        region_guides[hub] = {
            "rain_alert": rain_alert,
            "rain_prob_max_pct": max_rain,
            "weather_mode": "예보 확인 필요" if rain_alert is None else ("우천 대비 실내 우선 추천" if rain_alert else "야외·실내 후보 확인"),
            "validated_candidates_count": len(scored),
            "indoor_count": sum(1 for x in scored if x["is_indoor"]),
            "free_count": sum(1 for x in scored if x["is_free"] is True),
            "top_recommendations": scored[:8],
        }

    payload = {
        "schema": "cultureflow.integrated_living_outing.v1",
        "generated_at": datetime.now(KST).isoformat(),
        "totals": {
            "culture_catalog_performances": len(perfs),
            "tier2_validated_candidates": len(candidates),
            "metro_stations_covered": len(by_station),
            "metro_facilities_total": int(metro_doc.get("total_facilities") or 0),
            "kma_regions_active": len(kma_regions),
        },
        "catalog_top_regions": dict(perf_by_region.most_common(10)),
        "catalog_top_genres": dict(perf_by_genre.most_common(10)),
        "living_hub_recommendations": region_guides,
    }

    target = ROOT / "public" / "data" / "integrated_living_outing.json"
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=target.parent, delete=False) as output:
        json.dump(payload, output, ensure_ascii=False, indent=2)
        output.write("\n")
    Path(output.name).replace(target)

    print(f"[OK] integrated_living_outing.json: perfs={len(perfs)}, validated={len(candidates)}, hubs={len(region_guides)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
