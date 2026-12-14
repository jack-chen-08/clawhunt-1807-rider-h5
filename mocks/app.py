"""1807 联调 mock：按接口契约 v1 提供同意版本、会话、站点、预约、个人信息五组接口。

跑：uvicorn app:app --port 8001
真实实现里这些接口由任务 1（对话引擎）、任务 3（业务服务）提供，本 mock 只保证契约一致，
让 H5 能在任务 1/3 未就绪时独立跑通全流程。
"""
from __future__ import annotations

import copy
import re
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict

import externals

app = FastAPI(title="rider-h5 mock (contract v1)")


# ---------------------------------------------------------------------------
# 响应模型：OpenAPI 的 200 schema 之前全是 {}，集成方照文档写不出客户端。
# 这里给三个对外主实体补上 schema（字段与契约 v1 一致，不含内部字段）。
# ---------------------------------------------------------------------------
class StationOut(BaseModel):
    id: str
    name: str
    lat: float
    lng: float
    open_quota: int
    distance_km: float
    slots: list[str]


class StationListOut(BaseModel):
    items: list[StationOut]


class BookingOut(BaseModel):
    id: str
    candidate_id: str
    station_id: str
    station_name: str
    station_lat: float
    station_lng: float
    slot_start: str
    status: str
    created_at: str
    notice: str | None = None
    leader_virtual_no: str | None = None
    station_phone_masked: str | None = None


class ProfileOut(BaseModel):
    name_masked: str
    name_token: str
    birth_ym: str | None = None
    area_text: str | None = None
    job_type: str | None = None
    has_ebike: str | None = None   # 对外直接给「有/没有」，别让前端对着 true 猜
    start_text: str | None = None
    experience_text: str | None = None
    health_cert: str = "unknown"


class ExportCandidateOut(ProfileOut):
    phone_token: str = ""
    phone_collected: bool = False


class ExportOut(BaseModel):
    exported_at: str
    candidate: ExportCandidateOut
    consent: dict
    turns: list[dict]


class SessionOut(BaseModel):
    model_config = ConfigDict(extra="allow")

    session_id: str
    reply: str
    quick_replies: list[str] = []
    progress: dict
    actions: list[str] = []


class SessionStateOut(BaseModel):
    """GET /agent/sessions/{sid}：会话状态快照，断网重连后靠它对齐进度。"""
    session_id: str
    slots: dict
    status: str
    progress: dict
    consent_version: str
    consent_at: str
    booking_id: str | None = None
    source_channel: str | None = None


class MessageOut(BaseModel):
    # extra="allow"：契约字段写全，扩展字段（政策出处 source、工单号 handoff_ticket、
    # 站点卡 stations）不能被 response_model 剥掉，否则前端拿到的是残废响应。
    model_config = ConfigDict(extra="allow")

    reply: str
    quick_replies: list[str] = []
    progress: dict
    actions: list[str] = []
    policy: dict | None = None
    source: dict | None = None
    handoff_ticket: str | None = None
    stations: list[StationOut] | None = None


class TokenOut(BaseModel):
    token: str


class DetokenizeOut(BaseModel):
    value: str
    audited: bool


class ConsentVersionOut(BaseModel):
    version: str
    text_hash: str
    server_time: str


class RevokeOut(BaseModel):
    revoked: bool
    deleted_at: str
    revoked_tokens: int


class ErrorOut(BaseModel):
    code: str
    message: str




@app.exception_handler(RequestValidationError)
async def err_validation(request: Request, exc: RequestValidationError):
    """参数校验失败也走统一 {code, message} 信封，不让 FastAPI 的 {detail} 漏出去。"""
    first = exc.errors()[0] if exc.errors() else {}
    loc = ".".join(str(x) for x in first.get("loc", []) if x != "body")
    return JSONResponse(
        status_code=422,
        content={"code": "validation_error", "message": f"{loc}: {first.get('msg', 'invalid')}".strip(": ")},
    )


@app.exception_handler(HTTPException)
async def err_envelope(request: Request, exc: HTTPException):
    """契约 v1：错误体是 {code, message}，不是 FastAPI 默认的 {detail}。"""
    return JSONResponse(
        status_code=exc.status_code,
        content={"code": exc.detail, "message": exc.detail},
    )

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

def mask_name(name: str) -> str:
    """王三 → 王**，与契约示例一致：只留首字，其余打星。"""
    return (name[0] + "**") if name else ""


SLOTS = ["name", "birth_ym", "area_text", "job_type", "has_ebike", "start_text", "experience_text"]
SLOT_LABEL = {
    "name": "称呼",
    "birth_ym": "出生年月",
    "area_text": "意向区域",
    "job_type": "岗位意向",
    "has_ebike": "车辆",
    "start_text": "到岗时间",
    "experience_text": "配送经验",
}
ASK = {
    "name": "怎么称呼您？",
    "birth_ym": "您是哪年哪月出生的？",
    "area_text": "想在哪个区域跑？说个大概就行",
    "job_type": "想跑全职还是兼职？",
    "has_ebike": "自己有电动车吗？",
    "start_text": "什么时候能开始上班？",
    "experience_text": "以前送过外卖或快递吗？",
}
QUICK = {
    "name": ["张先生", "李女士"],
    "birth_ym": ["1990 年", "1995 年"],
    "area_text": ["朝阳区", "海淀区", "西湖区"],
    "job_type": ["全职", "兼职"],
    "has_ebike": ["有", "没有"],
    "start_text": ["明天", "这周内", "下个月"],
    "experience_text": ["送过两年", "没送过"],
}

SESSIONS: dict[str, dict[str, Any]] = {}
CONSENT_AT: dict[str, str] = {}
BOOKINGS: dict[str, dict[str, Any]] = {}
AUDIT: list[dict[str, Any]] = []  # 脱敏还原审计，契约要求需权限并留痕

CONSENT_VERSION = "v2026-11"
CONSENT_TEXT_HASH = "9f2c1e7ab0d34c8f"

# ---------- 抽取（mock 用规则，真实实现是任务 1 的 LLM 抽取） ----------

CN_NUM = {"零": 0, "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}


def _cn_to_int(s: str) -> int | None:
    if s.isdigit():
        return int(s)
    if len(s) == 1 and s in CN_NUM:
        return CN_NUM[s]
    if s == "十":
        return 10
    if "十" in s:
        a, _, b = s.partition("十")
        tens = CN_NUM.get(a, 1) if a else 1
        ones = CN_NUM.get(b, 0) if b else 0
        return tens * 10 + ones
    return None


def has_any(t: str, pat: str) -> bool:
    return re.search(pat, t) is not None


def extract(text: str, missing: str, strict: bool) -> Any:
    """strict=False：当前追问的槽位，可用宽松规则（用户只回两个字也得认）。
    strict=True：非当前槽位，只认强特征，避免「全职」被当成姓名。
    """
    t = text.strip()

    if missing == "name":
        m = re.search(r"(?:我叫|我是|叫我|姓名)\s*([\u4e00-\u9fa5]{1,4}|[A-Za-z]{2,20})", t)
        if m:
            return m.group(1)
        if strict:
            return None
        if re.fullmatch(r"[\u4e00-\u9fa5]{2,4}", t) or re.fullmatch(r"[A-Za-z]{2,20}", t):
            return t
        return None

    if missing == "birth_ym":
        m = re.search(r"(19|20)(\d{2})\s*[年\-/\.]\s*(\d{1,2})", t)
        if m:
            return f"{m.group(1)}{m.group(2)}-{int(m.group(3)):02d}"
        m = re.search(r"(\d{2})\s*年\s*(\d{1,2})?\s*月?", t)  # 91年5月 / 91年
        if m:
            yy = int(m.group(1))
            year = 1900 + yy if yy > 30 else 2000 + yy
            month = int(m.group(2)) if m.group(2) else 1
            return f"{year}-{month:02d}"
        m = re.search(r"([零一二三四五六七八九]{2,4})\s*年\s*([零一二三四五六七八九十]{1,3})?\s*月?", t)
        if m:
            year = _cn_to_int(m.group(1))
            month = _cn_to_int(m.group(2)) if m.group(2) else 1
            if year and year < 100:
                year += 1900
            if year and month:
                return f"{year}-{month:02d}"
        return None

    if missing == "area_text":
        m = re.search(r"([\u4e00-\u9fa5]{2,8}?(?:区|县|市|镇|街道|路|附近|周边))", t)
        if m:
            return m.group(1)
        if strict:
            return None
        if re.fullmatch(r"[\u4e00-\u9fa5]{2,10}", t):
            return t
        return None

    if missing == "job_type":
        if has_any(t, r"全职|全日制|专送"):
            return "fulltime"
        if has_any(t, r"兼职|周末|小时工|众包"):
            return "parttime"
        if strict:
            return None
        return None

    if missing == "has_ebike":
        if has_any(t, r"没有|没车|无车|借用|不带"):
            return False
        if strict:
            if has_any(t, r"有车|自备|自己的车|有电动车|有电瓶车"):
                return True
            return None
        if has_any(t, r"有|自备|自己的|电动车|电瓶车"):
            return True
        return None

    if missing == "start_text":
        if has_any(t, r"明天|后天|马上|立刻|随时|今天"):
            return "asap"
        if has_any(t, r"这周|本周|一周内|三天|几天"):
            return "this_week"
        if has_any(t, r"下个?月|半个月|月底"):
            return "next_month"
        if strict:
            return None
        return None

    if missing == "experience_text":
        m = re.search(r"([零一二三四五六七八九十两\d]+)\s*年", t)
        if m:
            raw = m.group(1).replace("两", "二")
            n = _cn_to_int(raw)
            # 年数得像个年数：「91年」是出生年份不是工龄，不排除会被当成「91 年经验」
            plausible = n is not None and 0 < n <= 50 and not re.fullmatch(r"(19|20)\d{2}", raw)
            if plausible:
                return f"{n}年"
            if not strict:
                return t
        if has_any(t, r"没(送过|干过|做过)|没有经验|第一次"):
            return "无经验"
        if has_any(t, r"送过|干过|做过|跑过|快递|外卖"):
            return "有经验"
        if strict:
            return None
        return None

    return None


def age_from_birth(birth_ym: str) -> int:
    y, m = int(birth_ym[:4]), int(birth_ym[5:7])
    today = date.today()
    age = today.year - y - ((today.month, today.day) < (m, 1))
    return age


def progress_of(sess: dict[str, Any]) -> dict[str, Any]:
    fields = [{"key": k, "label": SLOT_LABEL[k], "value": sess["slots"].get(k)}
              for k in SLOTS if sess["slots"].get(k) is not None]
    return {"done": len(fields), "total": len(SLOTS), "fields": fields}


# ---------- 接口 ----------


class ConsentReq(BaseModel):
    consent_version: str
    consent_at: str
    source_channel: str | None = None


class MsgReq(BaseModel):
    text: str
    source_channel: str | None = None


class BookingReq(BaseModel):
    # 契约 v1 的字段名：booking 挂 candidate_id / station_id / slot_start
    # 本 mock 没有真候选人表，candidate_id 就用会话 id 顶，
    # 兼容前端早前按 session_id 传的写法
    candidate_id: str | None = None
    session_id: str | None = None
    station_id: str
    slot_start: str | None = None
    slot: str | None = None

    def cand(self) -> str:
        return self.candidate_id or self.session_id or ""

    def slot_val(self) -> str:
        return self.slot_start or self.slot or ""


@app.get("/api/v1/consent/version", response_model=ConsentVersionOut)
def consent_version():
    # server_time 一起返回：同意时间用服务端时钟留痕，用户改手机时间不影响
    return {
        "version": CONSENT_VERSION,
        "text_hash": CONSENT_TEXT_HASH,
        "server_time": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }


@app.post("/api/v1/agent/sessions", response_model=SessionOut)
def create_session(req: ConsentReq):
    sid = "s_" + uuid.uuid4().hex[:12]
    # 留痕时间一律以服务端时钟落库；客户端传的只记偏差，不因手机时钟不准就阻断报名。
    srv_now = datetime.now(timezone.utc)
    skew_note = None
    try:
        sent = datetime.fromisoformat(req.consent_at.replace("Z", "+00:00"))
        if sent.tzinfo is None:
            sent = sent.replace(tzinfo=timezone.utc)
        skew = abs((srv_now - sent).total_seconds())
        if skew > 60:
            skew_note = f"client_clock_skew_{int(skew)}s_ignored"
    except ValueError:
        skew_note = "client_consent_at_unparseable_ignored"
    consent_at = srv_now.isoformat(timespec="seconds")
    SESSIONS[sid] = {
        "session_id": sid,
        "slots": {},
        "status": "collecting",
        "source_channel": req.source_channel,
        "consent_version": req.consent_version,
        "consent_at": consent_at,
        "consent_skew_note": skew_note,
        "turns": [],
        "booking_id": None,
    }
    CONSENT_AT[sid] = consent_at
    first = SLOTS[0]
    return {
        "session_id": sid,
        "reply": f"您好，我是 AI 报名助手。{ASK[first]}",
        "quick_replies": QUICK[first],
        "progress": progress_of(SESSIONS[sid]),
        "actions": [],
    }


@app.get("/api/v1/agent/sessions/{sid}", response_model=SessionStateOut)
def get_session(sid: str):
    s = SESSIONS.get(sid)
    if not s:
        raise HTTPException(404, "session_not_found")
    return {
        "session_id": sid,
        "slots": s["slots"],
        "status": s["status"],
        "progress": progress_of(s),
        "consent_version": s["consent_version"],
        "consent_at": s["consent_at"],
        "booking_id": s["booking_id"],
        "source_channel": s["source_channel"],
    }


@app.post("/api/v1/agent/sessions/{sid}/messages", response_model=MessageOut)
def post_message(sid: str, req: MsgReq):
    s = SESSIONS.get(sid)
    if not s:
        raise HTTPException(404, "session_not_found")

    text = req.text.strip()
    s["turns"].append({"role": "user", "text": text})

    # 转人工信号
    if text == "__handoff__" or re.search(r"转人工|找真人|人工客服", text):
        s["status"] = "handoff"
        s["turns"].append({"role": "assistant", "text": "已为您转人工，工单号 H" + sid[-6:].upper()})
        return {
            "reply": "已为您转人工，客服工单号 H" + sid[-6:].upper() + "，10 分钟内会有人联系您。",
            "quick_replies": [],
            "progress": progress_of(s),
            "actions": ["handoff"],
            "handoff_ticket": "H" + sid[-6:].upper(),
        }

    # 政策问题（含"多少钱/收入/补贴"等）→ 给出处回答
    if re.search(r"多少钱|收入|工资|补贴|单价|结算|保险|押金|罚款", text):
        s["turns"].append({"role": "assistant", "text": "政策回答"})
        return {
            "reply": "按用工方规则，结算周期与单价以站点公示为准，具体金额请以签约时的书面规则为准。",
            "quick_replies": ["继续报名", "转人工"],
            "progress": progress_of(s),
            "actions": [],
            "source": {"title": "骑手招募与结算规则", "version": "v3", "section": "第 2 节"},
        }

    # 敏感信息
    if re.search(r"\d{17}[\dXx]|\d{16,19}", text):
        s["turns"].append({"role": "assistant", "text": "隐去敏感信息"})
        return {
            "reply": "不用发身份证号或银行卡，报名用不到，我把这条信息隐去了。",
            "quick_replies": [],
            "progress": progress_of(s),
            "actions": [],
        }

    missing = [k for k in SLOTS if s["slots"].get(k) is None]
    if not missing:
        if not s["booking_id"]:
            return {
                "reply": "信息齐了，我给您推荐几个站点，选一个就能约面试。",
                "quick_replies": [],
                "progress": progress_of(s),
                "actions": ["show_stations"],
            }
        return {
            "reply": "已经约好了。",
            "quick_replies": [],
            "progress": progress_of(s),
            "actions": [],
        }

    cur = missing[0]
    val = extract(text, cur, strict=False)
    if val is None:
        return {
            "reply": f"没太听清，{ASK[cur]}",
            "quick_replies": QUICK[cur],
            "progress": progress_of(s),
            "actions": [],
        }

    # 一轮多槽位：当前槽位用宽松规则，其余用强特征规则。
    # 「明天就能来，以前送过两年」这种一句话答两项很常见，逐项追问会把 7 轮拖成 10 轮。
    filled: list[tuple[str, Any]] = [(cur, val)]
    for k in missing[1:]:
        v2 = extract(text, k, strict=True)
        if v2 is not None:
            filled.append((k, v2))

    for k, v in filled:
        if k == "birth_ym":
            age = age_from_birth(v)
            if age < 18:
                s["status"] = "end_minor"
                s["turns"].append({"role": "assistant", "text": "未成年终止"})
                return {
                    "reply": f"您 {age} 岁，未满 18 周岁，按规定不能从事骑手岗位。感谢关注，等您满 18 岁再来。",
                    "quick_replies": [],
                    "progress": progress_of(s),
                    "actions": ["end_minor"],
                }
            if age > 60:
                s["slots"]["birth_ym"] = v
                return {
                    "reply": "这个年龄段需要站点单独确认，我先帮您转人工。",
                    "quick_replies": [],
                    "progress": progress_of(s),
                    "actions": ["handoff"],
                }
        s["slots"][k] = v
        s["turns"].append({"role": "assistant", "text": f"{SLOT_LABEL[k]}={v}"})

    missing = [k for k in SLOTS if s["slots"].get(k) is None]
    if not missing:
        s["status"] = "complete"
        return {
            "reply": "信息齐了，我给您推荐几个站点，选一个就能约面试。",
            "quick_replies": [],
            "progress": progress_of(s),
            "actions": ["show_stations"],
        }

    nxt = missing[0]
    return {
        "reply": ASK[nxt],
        "quick_replies": QUICK[nxt],
        "progress": progress_of(s),
        "actions": [],
    }


# 契约 v1：station 必须有 id / name / lat / lng / open_quota。
# distance_km 与 slots 是推荐接口的附加字段（卡片三要素要用），不属于 station 实体。
STATIONS = [
    {"id": "st_001", "name": "望京站", "lat": 39.9968, "lng": 116.4700, "open_quota": 8,
     "distance_km": 1.2, "slots": ["明天 09:00", "明天 14:00", "后天 10:00"]},
    {"id": "st_002", "name": "国贸站", "lat": 39.9088, "lng": 116.4570, "open_quota": 3,
     "distance_km": 2.7, "slots": ["明天 10:00", "后天 15:00"]},
    {"id": "st_003", "name": "中关村站", "lat": 39.9836, "lng": 116.3164, "open_quota": 0,
     "distance_km": 4.1, "slots": []},
]

# 配额初始值存档：E2E 可以反复跑，每次先 reset 回初始状态。
# 不存这份档，open_quota 只减不增，同一容器跑第二遍 E2E 就全红。
_STATIONS_SEED = copy.deepcopy(STATIONS)


@app.post("/api/v1/test/reset")
def test_reset():
    """仅供自动化测试：把 mock 恢复到启动态，保证 E2E 可重复执行。"""
    STATIONS[:] = copy.deepcopy(_STATIONS_SEED)
    SESSIONS.clear()
    CONSENT_AT.clear()
    BOOKINGS.clear()
    externals._LOCAL_VAULT.clear()
    externals._REVOKED.clear()
    return {"reset": True, "stations": len(STATIONS)}


@app.get("/api/v1/stations/recommend", response_model=StationListOut)
def recommend(session_id: str | None = None):
    rows = sorted(STATIONS, key=lambda x: (x["open_quota"] == 0, x["distance_km"]))
    return {"items": rows}


@app.post("/api/v1/bookings", response_model=BookingOut)
def create_booking(req: BookingReq):
    # 契约里 booking 的候选人是 candidate_id；本 mock 用会话 id 代替（任务 5 才给真 id）
    s = SESSIONS.get(req.cand())
    if not s:
        raise HTTPException(404, "session_not_found")
    st = next((x for x in STATIONS if x["id"] == req.station_id), None)
    if not st:
        raise HTTPException(404, "station_not_found")
    if st["open_quota"] <= 0:
        raise HTTPException(409, "no_quota")
    st["open_quota"] -= 1
    bid = "b_" + uuid.uuid4().hex[:10]
    BOOKINGS[bid] = {
        "id": bid,
        "candidate_id": req.cand(),
        "station_id": req.station_id,
        "station_name": st["name"],
        "station_lat": st["lat"],
        "station_lng": st["lng"],
        "slot_start": req.slot_val(),
        "status": "booked",
        "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "notice": "带上身份证原件与健康证，找站长李工报到",
        "leader_virtual_no": "4001234567",
        "station_phone_masked": "138****8000",
    }
    s["booking_id"] = bid
    return BOOKINGS[bid]


@app.get("/api/v1/bookings/{bid}", response_model=BookingOut)
def get_booking(bid: str):
    b = BOOKINGS.get(bid)
    if not b:
        raise HTTPException(404, "booking_not_found")
    return b


@app.patch("/api/v1/bookings/{bid}", response_model=BookingOut)
def reschedule(bid: str, body: dict):
    b = BOOKINGS.get(bid)
    if not b:
        raise HTTPException(404, "booking_not_found")
    slot = body.get("slot_start") or body.get("slot")
    if not slot:
        raise HTTPException(422, "slot_required")
    if b["status"] == "cancelled":
        raise HTTPException(400, "booking_cancelled")
    # 换站：先退回旧站名额，再从新站占一个，避免旧站名额永久蒸发
    old = next((x for x in STATIONS if x["id"] == b["station_id"]), None)
    new_id = body.get("station_id")
    if new_id and new_id != b["station_id"]:
        nst = next((x for x in STATIONS if x["id"] == new_id), None)
        if not nst:
            raise HTTPException(404, "station_not_found")
        if nst["open_quota"] <= 0:
            raise HTTPException(409, "no_quota")
        if old:
            old["open_quota"] += 1
        nst["open_quota"] -= 1
        b["station_id"] = new_id
        b["station_name"] = nst["name"]
    b["slot_start"] = slot
    b["status"] = "booked"
    return b


@app.delete("/api/v1/bookings/{bid}", response_model=BookingOut)
def cancel(bid: str):
    """取消预约：只对 booked 回补名额，重复取消幂等返回，不虚增配额。"""
    b = BOOKINGS.get(bid)
    if not b:
        raise HTTPException(404, "booking_not_found")
    if b["status"] != "cancelled":
        st = next((x for x in STATIONS if x["id"] == b["station_id"]), None)
        if st:
            st["open_quota"] += 1
        b["status"] = "cancelled"
    return b


def _name_token(s: dict, name: str) -> str:
    """每个会话独立 token：同名两个会话互不影响，撤回只作废自己的那个。"""
    toks = s.setdefault("tokens", {})
    if not name:
        return ""
    if "name" not in toks:
        toks["name"] = externals.tokenize("name", name)
    return toks["name"]


@app.get("/api/v1/me/profile", response_model=ProfileOut)
def me_profile(session_id: str):
    s = SESSIONS.get(session_id)
    if not s or s.get("status") == "revoked":
        raise HTTPException(404, "session_not_found")
    if s.get("status") in ("end_minor", "handoff"):
        # 未成年终止后不得再采集/导出；转人工后由人工接手，自助通道关闭
        raise HTTPException(403, "session_closed")
    name = s["slots"].get("name") or ""
    return {
        "name_masked": mask_name(name),
        # 契约 candidate.name_token：姓名落库只存 token，明文留在任务 5 保险箱。
        # mock 走本地替身（见 externals.tokenize），生产配 VAULT_BASE_URL 即切真保险箱。
        "name_token": _name_token(s, name),
        "birth_ym": s["slots"].get("birth_ym"),
        "area_text": s["slots"].get("area_text"),
        "job_type": {"fulltime": "全职", "parttime": "兼职"}.get(s["slots"].get("job_type"), s["slots"].get("job_type")),
        "has_ebike": ("有" if s["slots"].get("has_ebike") else "没有") if isinstance(s["slots"].get("has_ebike"), bool) else "",
        # 抽取早期落的是 this_week/next_month，两套键都认，免得把英文枚举上屏
        "start_text": {"asap": "随时", "week": "一周内", "this_week": "一周内", "month": "一个月内", "next_month": "一个月内"}.get(s["slots"].get("start_text"), ""),
        "experience_text": s["slots"].get("experience_text"),
        # 本任务 7 项报名不含手机号（见需求正文 7 项清单），故 phone_token 为空。
        # station_phone_masked 是站长虚拟号，与求职者手机号无关。
        "phone_token": "",
        "phone_collected": False,
        # 契约 candidate 含 health_cert(none|holding|processing|unknown)；
        # 本单 7 项清单不含健康证，留采集位为 0 值，发单方若纳入 24h 内补齐。
        "health_cert": s["slots"].get("health_cert", "unknown"),
        "station_phone_masked": "138****8000",
    }


EDITABLE_FIELDS = {"area_text", "job_type", "has_ebike", "start_text", "experience_text"}
_CN_TO_CODE = {
    "job_type": {"全职": "fulltime", "兼职": "parttime"},
    "start_text": {"随时": "asap", "一周内": "week", "一个月内": "month"},
    # 漏这条的时候前端选「没有」直接 500，/me 整页跟着打空
    "has_ebike": {"有": True, "没有": False},
}


class ProfilePatchIn(BaseModel):
    session_id: str
    patch: dict[str, str]


@app.patch("/api/v1/me/profile", response_model=ProfileOut)
def me_profile_patch(body: ProfilePatchIn):
    """AC4「更正」：报名后本人可改的 5 项。

    姓名、出生年月、手机号涉身份与年龄合规，不走自助改，页面引导核身。
    """
    s = SESSIONS.get(body.session_id)
    if not s or s.get("status") == "revoked":
        raise HTTPException(404, "session_not_found")
    if s.get("status") in ("end_minor", "handoff"):
        # 未成年终止后不得再采集/导出；转人工后由人工接手，自助通道关闭
        raise HTTPException(403, "session_closed")
    if not body.patch:
        raise HTTPException(400, "empty_patch")
    bad = sorted(k for k in body.patch if k not in EDITABLE_FIELDS)
    if bad:
        raise HTTPException(400, "field_not_editable:" + ",".join(bad))
    for k, v in body.patch.items():
        val = str(v).strip()
        if not val:
            raise HTTPException(400, "empty_value:" + k)
        s["slots"][k] = _CN_TO_CODE.get(k, {}).get(val, val)
    s["turns"].append({"role": "system", "text": "corrected:" + ",".join(sorted(body.patch))})
    return me_profile(body.session_id)


@app.get("/api/v1/me/export", response_model=ExportOut)
def me_export(session_id: str):
    s = SESSIONS.get(session_id)
    if not s or s.get("status") == "revoked":
        raise HTTPException(404, "session_not_found")
    if s.get("status") in ("end_minor", "handoff"):
        # 未成年终止后不得再采集/导出；转人工后由人工接手，自助通道关闭
        raise HTTPException(403, "session_closed")
    slots = s["slots"]
    # 掩码口径按契约：姓名 王**。真实值只在任务 5 保险箱里，本端只存 token。
    name = slots.get("name") or ""
    return {
        "exported_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "candidate": {
            "name_masked": mask_name(name),
            "name_token": _name_token(s, name),
            "phone_token": "",
            "phone_collected": False,
            "health_cert": slots.get("health_cert", "unknown"),
            # 显式给中文口径，别把 True / this_week 这种内部值直接导出给用户
            "has_ebike": ("有" if slots.get("has_ebike") else "没有") if isinstance(slots.get("has_ebike"), bool) else "",
            "start_text": {"asap": "随时", "week": "一周内", "this_week": "一周内", "month": "一个月内", "next_month": "一个月内"}.get(slots.get("start_text"), ""),
            **{k: v for k, v in slots.items() if k not in ("name", "has_ebike", "start_text")},
        },
        "consent": {"version": s["consent_version"], "at": s["consent_at"]},
        "turns": s["turns"],
    }


@app.post("/api/v1/me/revoke", response_model=RevokeOut)
def me_revoke(body: dict):
    sid = body.get("session_id")
    s = SESSIONS.get(sid)
    if not s or s.get("status") == "revoked":
        raise HTTPException(404, "session_not_found")
    # 撤回是数据权利，转人工或未成年终止后仍要能撤回，所以这里不挡 end_minor/handoff
    toks = [v for v in s.get("tokens", {}).values() if v]
    # 撤回「并删除」：名下未取消的预约一并取消，占用的名额回补给站点。
    # 否则撤完 BOOKINGS 里还挂着 candidate_id，名额漏掉不回来。
    for b in BOOKINGS.values():
        if b.get("candidate_id") == sid and b.get("status") != "cancelled":
            b["status"] = "cancelled"
            for st in STATIONS:
                if st["id"] == b.get("station_id"):
                    st["open_quota"] += 1
    s["status"] = "revoked"
    s["slots"] = {}
    s["turns"] = []
    n_tok = externals.revoke_tokens(toks)
    s["tokens"] = {}
    return {
        "revoked": True,
        "deleted_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "revoked_tokens": n_tok,
    }


@app.get("/api/v1/health")
def health():
    return {"ok": True, "date": (date.today() + timedelta()).isoformat()}


# ---------- 保险箱接口：本端 mock 提供本地替身，便于演示任务 5 的接口形状 ----------
# 生产由任务 5 提供真保险箱，本端通过 VAULT_BASE_URL 切过去，代码不变。


class TokenizeIn(BaseModel):
    type: str
    value: str


class DetokenizeIn(BaseModel):
    token: str
    reason: str = ""


@app.post("/api/v1/vault/tokenize", response_model=TokenOut)
def vault_tokenize(body: TokenizeIn):
    if body.type not in ("name", "phone"):
        raise HTTPException(400, "bad_type")
    return {"token": externals.tokenize(body.type, body.value)}


@app.post("/api/v1/vault/detokenize", response_model=DetokenizeOut)
def vault_detokenize(body: DetokenizeIn):
    # 契约要求脱敏还原需权限并写审计，mock 里只校验 reason 非空并留一行审计
    if not body.reason.strip():
        raise HTTPException(403, "reason_required")
    if externals.is_revoked(body.token):
        raise HTTPException(403, "token_revoked")
    if body.token not in externals._LOCAL_VAULT:
        raise HTTPException(404, "token_not_found")
    AUDIT.append(
        {"at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "token": body.token, "reason": body.reason}
    )
    return {"value": externals.detokenize(body.token, body.reason), "audited": True}


@app.get("/api/v1/debug/config")
def debug_config():
    """评审可直接查看当前接了谁、走的是外部服务还是本地降级。"""
    return externals.config_snapshot()


@app.get("/api/v1/debug/audit")
def debug_audit():
    return {"items": AUDIT[-50:], "count": len(AUDIT)}
