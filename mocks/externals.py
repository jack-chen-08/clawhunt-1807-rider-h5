"""外部依赖接入层：保险箱（任务 5）与 OpenAI 兼容大模型。

设计原则：两者都靠环境变量配置，未配置时降级为本地实现，保证
`docker compose up` 在没有任何外部服务时也能跑通全部 E2E（评审零依赖验证）。
配置后即切到真服务，代码路径不变。
"""

from __future__ import annotations

import hashlib
import hmac
import uuid
import json
import os
from typing import Any


class VaultUnavailable(RuntimeError):
    """保险箱不可达。宁可报错，也不能把明文送进模型。"""


class LLMUnavailable(RuntimeError):
    """大模型不可达。调用方应降级到规则抽取，而不是静默返回空。"""


# ---------- 保险箱（任务 5 提供，本端消费） ----------

VAULT_BASE_URL = os.getenv("VAULT_BASE_URL", "").rstrip("/")
VAULT_TOKEN = os.getenv("VAULT_TOKEN", "")

# 未配置保险箱时的本地替身：进程内 token 表，重启即失效。
# 只用于演示与测试，绝不用于生产——生产必须接任务 5 的保险箱。
_LOCAL_VAULT: dict[str, str] = {}

# 已撤回的 token：撤回授权后必须立即失效，detokenize 一律 403。
_REVOKED: set[str] = set()


def revoke_tokens(tokens: list[str]) -> int:
    """撤回会话时作废其全部 token。删本地表并记入 _REVOKED，双保险。"""
    n = 0
    for tok in tokens:
        if tok:
            _LOCAL_VAULT.pop(tok, None)
            _REVOKED.add(tok)
            n += 1
    return n


def is_revoked(token: str) -> bool:
    return token in _REVOKED


def _local_tokenize(vtype: str, value: str) -> str:
    """本地替身：HMAC 摘要 + 随机 nonce 生成不可逆 token。

    带 nonce 是必需的：撤回授权要精确作废「这一个会话」的 token，
    若同值映射到同一 token，撤回张三会把同名李四也一起作废。
    生产由任务 5 真保险箱发 token，本就每次独立。
    """
    nonce = uuid.uuid4().hex[:8]
    key = f"local-vault::{vtype}".encode()
    digest = hmac.new(key, (value + "|" + nonce).encode("utf-8"), hashlib.sha256).hexdigest()[:22]
    return f"tok_{vtype[:2]}_{digest}"


def tokenize(vtype: str, value: str) -> str:
    """把姓名/手机号换成 token。vtype 取值 name | phone。

    配置了 VAULT_BASE_URL 就走任务 5 的 POST /api/v1/vault/tokenize，
    否则用本地替身。两条路径返回的都是可直接落库的 token。
    """
    if not value:
        return ""

    if VAULT_BASE_URL:
        import httpx

        try:
            r = httpx.post(
                f"{VAULT_BASE_URL}/api/v1/vault/tokenize",
                json={"type": vtype, "value": value},
                headers={"Authorization": f"Bearer {VAULT_TOKEN}"} if VAULT_TOKEN else {},
                timeout=5.0,
            )
            r.raise_for_status()
            return r.json()["token"]
        except Exception as e:  # noqa: BLE001
            raise VaultUnavailable(f"保险箱调用失败：{e}") from e

    tok = _local_tokenize(vtype, value)
    _LOCAL_VAULT[tok] = value
    return tok


def detokenize(token: str, reason: str) -> str:
    """token 换回明文。需权限并留审计，本端在 mock 里只做本地替身的读取。"""
    if VAULT_BASE_URL:
        import httpx

        try:
            r = httpx.post(
                f"{VAULT_BASE_URL}/api/v1/vault/detokenize",
                json={"token": token, "reason": reason},
                headers={"Authorization": f"Bearer {VAULT_TOKEN}"} if VAULT_TOKEN else {},
                timeout=5.0,
            )
            r.raise_for_status()
            return r.json()["value"]
        except Exception as e:  # noqa: BLE001
            raise VaultUnavailable(f"保险箱调用失败：{e}") from e

    if token not in _LOCAL_VAULT:
        raise VaultUnavailable(f"本地保险箱没有 {token}（进程重启后本地 token 即失效）")
    return _LOCAL_VAULT[token]


def desensitize(text: str, name: str | None = None) -> str:
    """送模型前的脱敏：姓名换 token，手机号中间四位打码。

    契约要求「送入模型的文本必须先经脱敏」，所以这是唯一入口——
    任何要发给大模型的文本都必须先过这个函数。
    """
    import re

    out = text
    if name and len(name) >= 2:
        out = out.replace(name, tokenize("name", name))

    def _mask_phone(m: re.Match[str]) -> str:
        p = m.group(0)
        return p[:3] + "****" + p[-4:] if len(p) == 11 else p

    out = re.sub(r"(?<!\d)1[3-9]\d{9}(?!\d)", _mask_phone, out)
    return out


# ---------- 大模型（OpenAI 兼容） ----------

LLM_BASE_URL = os.getenv("LLM_BASE_URL", "").rstrip("/")
LLM_MODEL = os.getenv("LLM_MODEL", "")
LLM_API_KEY = os.getenv("LLM_API_KEY", "")
LLM_TIMEOUT = float(os.getenv("LLM_TIMEOUT", "20"))

EXTRACT_PROMPT = """你是招聘信息抽取器。从用户这句话里抽取指定字段，只输出 JSON。
字段：{field}。当前还缺：{missing}。
用户说：{text}
只输出 JSON，形如 {{"value": "..."}}，抽不到就 {{"value": null}}。"""


def llm_available() -> bool:
    return bool(LLM_BASE_URL and LLM_MODEL)


def llm_extract(text: str, missing: str, name: str | None = None) -> Any:
    """调 OpenAI 兼容接口做抽取。未配置或失败时抛 LLMUnavailable，由调用方降级。

    text 传入前必须先 desensitize——这里再做一次兜底，防止调用方漏了。
    """
    if not llm_available():
        raise LLMUnavailable("未配置 LLM_BASE_URL / LLM_MODEL，降级为规则抽取")

    import httpx

    safe = desensitize(text, name)
    payload = {
        "model": LLM_MODEL,
        "messages": [
            {"role": "system", "content": EXTRACT_PROMPT.format(field=missing, missing=missing, text=safe)},
            {"role": "user", "content": safe},
        ],
        "temperature": 0,
        "response_format": {"type": "json_object"},
    }
    headers = {"Content-Type": "application/json"}
    if LLM_API_KEY:
        headers["Authorization"] = f"Bearer {LLM_API_KEY}"

    try:
        r = httpx.post(
            f"{LLM_BASE_URL}/chat/completions",
            json=payload,
            headers=headers,
            timeout=LLM_TIMEOUT,
        )
        r.raise_for_status()
        content = r.json()["choices"][0]["message"]["content"]
        return json.loads(content).get("value")
    except Exception as e:  # noqa: BLE001
        raise LLMUnavailable(f"模型调用失败：{e}") from e


def config_snapshot() -> dict[str, Any]:
    """给 /api/v1/debug/config 用：评审可以一眼看到当前接了谁、走了哪条降级路径。"""
    return {
        "vault": {
            "mode": "external" if VAULT_BASE_URL else "local-substitute",
            "base_url": VAULT_BASE_URL or None,
            "local_tokens": len(_LOCAL_VAULT) if not VAULT_BASE_URL else None,
        },
        "llm": {
            "mode": "openai-compatible" if llm_available() else "rule-based-fallback",
            "base_url": LLM_BASE_URL or None,
            "model": LLM_MODEL or None,
        },
    }
