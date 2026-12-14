from datetime import datetime, timezone
"""契约测试：逐条比对「共用接口契约 v1」里本任务用到的字段与取值。
这不是业务测试，只保证字段名、类型、枚举值不被改动——任务 1/3/5 接进来时对得上。
"""
import re

import pytest
from fastapi.testclient import TestClient

from app import app

client = TestClient(app)

ACTIONS = {"show_stations", "booking_confirmed", "handoff", "end_minor"}
SLOT_KEYS = ["name", "birth_ym", "area_text", "job_type", "has_ebike", "start_text", "experience_text"]


@pytest.fixture()
def sid():
    r = client.post("/api/v1/agent/sessions", json={
        "consent_version": "v2026-11",
        "consent_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source_channel": "poster_hz_01",
    })
    assert r.status_code == 200, r.text
    return r.json()["session_id"]


def test_openapi_served():
    r = client.get("/openapi.json")
    assert r.status_code == 200
    spec = r.json()
    assert spec["openapi"].startswith("3.")
    assert "/api/v1/agent/sessions" in spec["paths"]


def test_consent_version_shape():
    r = client.get("/api/v1/consent/version")
    assert r.status_code == 200
    body = r.json()
    assert set(["version", "text_hash"]).issubset(body)
    assert isinstance(body["version"], str) and body["version"]


def test_session_created_with_contract_fields(sid):
    assert re.fullmatch(r"[0-9a-f-]{8,}", sid) or len(sid) >= 6
    r = client.get(f"/api/v1/agent/sessions/{sid}")
    assert r.status_code == 200
    s = r.json()
    for k in ["session_id", "status", "progress", "source_channel"]:
        assert k in s, f"缺字段 {k}"
    assert s["status"] in {"new", "collecting", "complete", "booked", "interviewed", "hired", "rejected", "handoff"}


def test_message_response_shape(sid):
    r = client.post(f"/api/v1/agent/sessions/{sid}/messages", json={"text": "我叫王三"})
    assert r.status_code == 200
    b = r.json()
    assert set(["reply", "quick_replies", "progress", "actions"]).issubset(b)
    assert isinstance(b["reply"], str) and b["reply"]
    assert isinstance(b["quick_replies"], list)
    assert set(b["actions"]).issubset(ACTIONS), b["actions"]
    p = b["progress"]
    assert set(["done", "total", "fields"]).issubset(p)
    assert p["total"] == 7
    assert isinstance(p["fields"], list)
    for f in p["fields"]:
        assert {"key", "label"}.issubset(f)
        assert f["key"] in SLOT_KEYS


def test_progress_reaches_7_and_actions_valid(sid):
    answers = ["我叫王三", "91年5月", "朝阳区", "全职", "有", "明天就能来，以前送过两年"]
    last = None
    for a in answers:
        r = client.post(f"/api/v1/agent/sessions/{sid}/messages", json={"text": a})
        assert r.status_code == 200
        last = r.json()
        assert set(last["actions"]).issubset(ACTIONS)
    assert last["progress"]["done"] == 7
    assert "show_stations" in last["actions"]


def test_station_card_three_elements(sid):
    for a in ["我叫王三", "91年5月", "朝阳区", "全职", "有", "明天就能来"]:
        client.post(f"/api/v1/agent/sessions/{sid}/messages", json={"text": a})
    r = client.get("/api/v1/stations/recommend")
    assert r.status_code == 200
    body = r.json()
    assert "items" in body, body
    items = body["items"]
    assert isinstance(items, list) and items
    for st in items:
        for k in ["id", "name", "distance_km", "open_quota", "slots"]:
            assert k in st, f"站点卡缺 {k}"
        assert isinstance(st["open_quota"], int)
        assert isinstance(st["slots"], list)


def test_booking_and_masks(sid):
    for a in ["我叫王三", "91年5月", "朝阳区", "全职", "有", "明天就能来"]:
        client.post(f"/api/v1/agent/sessions/{sid}/messages", json={"text": a})
    st = client.get("/api/v1/stations/recommend").json()["items"][0]
    r = client.post("/api/v1/bookings", json={
        "candidate_id": sid,
        "station_id": st["id"],
        "slot_start": st["slots"][0],
    })
    assert r.status_code == 200
    bid = r.json()["id"]
    assert bid

    det = client.get(f"/api/v1/bookings/{bid}").json()
    assert det["status"] in {"booked", "cancelled", "done", "no_show"}
    assert re.fullmatch(r"1\d{2}\*{4}\d{4}", det["station_phone_masked"]), det.get("station_phone_masked")

    exp = client.get("/api/v1/me/export", params={"session_id": sid}).json()
    assert "candidate" in exp, exp
    exp = exp["candidate"]
    assert re.fullmatch(r".\*{2}", exp["name_masked"]), exp.get("name_masked")
    # 本单 7 项报名不含手机号：phone_token 为空、phone_collected 为 False（不编造号码）
    assert exp["phone_token"] == "" and exp["phone_collected"] is False, exp
    # 契约 candidate 含 health_cert 枚举，本端留采集位为 unknown
    assert exp.get("health_cert") in ("none", "holding", "processing", "unknown"), exp


def test_error_envelope(sid):
    r = client.get("/api/v1/agent/sessions/does-not-exist")
    assert r.status_code == 404
    b = r.json()
    assert set(["code", "message"]).issubset(b), b


def test_validation_error_envelope():
    """参数校验失败也走统一 {code, message}，不漏 FastAPI 的 {detail}。"""
    r = client.post("/api/v1/agent/sessions", json={})
    assert r.status_code == 422, r.text
    body = r.json()
    assert "detail" not in body, body
    assert body["code"] == "validation_error", body
    assert isinstance(body["message"], str) and body["message"], body


def test_consent_at_from_server_clock():
    """留痕时间以服务端时钟为准：前端伪造时间戳不阻断报名，但落库的是服务端时间。"""
    r = client.post(
        "/api/v1/agent/sessions",
        json={"consent_version": "v1", "consent_at": "1970-01-01T00:00:00Z"},
    )
    assert r.status_code == 200, r.text
    sid = r.json()["session_id"]
    st = client.get(f"/api/v1/agent/sessions/{sid}")
    assert st.status_code == 200, st.text
    # 伪造的 1970 没进库，stored 是服务端当前时间
    assert not st.json()["consent_at"].startswith("1970"), st.json()["consent_at"]
    assert st.json()["consent_at"][:4] >= "2026", st.json()["consent_at"]
