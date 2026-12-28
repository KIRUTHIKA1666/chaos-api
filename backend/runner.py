import json
import time
import asyncio
from typing import AsyncGenerator, List, Dict, Any
from urllib.parse import urlparse
import httpx
from ai_fuzzer import ChaosTestCase

ALLOWED_HOSTS = {"localhost", "127.0.0.1", "0.0.0.0", "::1"}

def validate_target_url(base_url: str) -> str:
    """Enforces safety guardrail: only allow local/sandboxed target APIs."""
    parsed = urlparse(base_url.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise ValueError("Invalid URL. Include http:// or https:// (e.g., http://localhost:8001).")
    if parsed.hostname.lower() not in ALLOWED_HOSTS:
        raise ValueError(
            f"Safety Guardrail: Host '{parsed.hostname}' is blocked. "
            "ChaosAPI only stress-tests localhost / 127.0.0.1 targets."
        )
    return base_url.rstrip("/")

def build_curl_command(url: str, method: str, headers: Dict[str, str], body_str: str | None) -> str:
    """Generates a copy-pasteable cURL command so developers can reproduce crashes."""
    parts = [f"curl -X {method} '{url}'"]
    all_headers = {"Content-Type": "application/json", **headers}
    for k, v in all_headers.items():
        parts.append(f"-H '{k}: {v}'")
    if body_str:
        escaped = body_str.replace("'", "'\\''")
        parts.append(f"-d '{escaped}'")
    return " \\\n  ".join(parts)

async def execute_single_test(
    client: httpx.AsyncClient,
    semaphore: asyncio.Semaphore,
    base_url: str,
    test: ChaosTestCase
) -> Dict[str, Any]:
    """Fires a single mutated request under semaphore rate-limiting and grades the result."""
    async with semaphore:
        full_url = f"{base_url}{test.endpoint}"
        parsed_body = None
        if test.body_json:
            try:
                parsed_body = json.loads(test.body_json)
            except json.JSONDecodeError:
                parsed_body = test.body_json

        start_time = time.perf_counter()
        try:
            response = await client.request(
                method=test.method.upper(),
                url=full_url,
                headers=test.headers,
                params=test.query_params,
                json=parsed_body if isinstance(parsed_body, (dict, list)) else None,
                content=parsed_body if isinstance(parsed_body, str) else None,
                timeout=8.0,
            )
            latency_ms = round((time.perf_counter() - start_time) * 1000, 2)
            status = response.status_code
            response_preview = response.text[:300]

            if status >= 500:
                verdict = "CRASH_500"
                passed = False
            elif status in test.expected_safe_status or (400 <= status < 500):
                verdict = "RESILIENT_4XX"
                passed = True
            else:
                verdict = "UNVALIDATED_2XX"
                passed = False

        except httpx.TimeoutException:
            latency_ms = round((time.perf_counter() - start_time) * 1000, 2)
            status = 408
            response_preview = "Request timed out after 8.0s"
            verdict = "TIMEOUT"
            passed = False
        except Exception as exc:
            latency_ms = round((time.perf_counter() - start_time) * 1000, 2)
            status = 0
            response_preview = f"Connection error: {str(exc)}"
            verdict = "CONNECTION_ERROR"
            passed = False

        return {
            "test_name": test.test_name,
            "category": test.category,
            "endpoint": test.endpoint,
            "method": test.method.upper(),
            "status_code": status,
            "latency_ms": latency_ms,
            "verdict": verdict,
            "passed": passed,
            "payload": test.body_json,
            "response_preview": response_preview,
            "curl": build_curl_command(full_url, test.method.upper(), test.headers, test.body_json),
        }

async def stream_chaos_run(
    base_url: str,
    test_cases: List[ChaosTestCase],
    concurrency: int = 5
) -> AsyncGenerator[str, None]:
    """Runs all tests concurrently and yields SSE events as each finishes."""
    clean_url = validate_target_url(base_url)
    semaphore = asyncio.Semaphore(max(1, min(concurrency, 10)))

    yield f"data: {json.dumps({'type': 'start', 'total': len(test_cases)})}\n\n"

    async with httpx.AsyncClient() as client:
        tasks = [
            asyncio.create_task(execute_single_test(client, semaphore, clean_url, tc))
            for tc in test_cases
        ]

        for completed_task in asyncio.as_completed(tasks):
            result = await completed_task
            yield f"data: {json.dumps({'type': 'result', 'data': result})}\n\n"

    yield f"data: {json.dumps({'type': 'complete'})}\n\n"
