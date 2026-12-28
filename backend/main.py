import json
from typing import Optional, Dict, Any
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
import httpx

from ai_fuzzer import generate_chaos_payloads
from runner import validate_target_url, stream_chaos_run

app = FastAPI(title="ChaosAPI Orchestrator", version="1.0.0")

# Allow Vite React frontend on localhost:5173
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class ChaosRunRequest(BaseModel):
    target_base_url: str = Field(default="http://localhost:8001")
    openapi_json: Optional[str] = Field(
        default=None,
        description="Optional pasted OpenAPI JSON string. If omitted, ChaosAPI fetches {target_base_url}/openapi.json"
    )
    max_cases: int = Field(default=20, ge=5, le=50)
    concurrency: int = Field(default=5, ge=1, le=10)

@app.get("/health")
def health_check():
    return {"status": "ok", "service": "ChaosAPI Orchestrator"}

@app.post("/api/run-chaos")
async def run_chaos_test(req: ChaosRunRequest):
    # 1. Enforce localhost safety guardrail
    try:
        clean_url = validate_target_url(req.target_base_url)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    # 2. Load OpenAPI Schema (either pasted by user or auto-fetched from target /openapi.json)
    schema: Dict[str, Any]
    if req.openapi_json and req.openapi_json.strip():
        try:
            schema = json.loads(req.openapi_json)
        except json.JSONDecodeError as e:
            raise HTTPException(status_code=400, detail=f"Invalid OpenAPI JSON pasted: {str(e)}")
    else:
        try:
            async with httpx.AsyncClient() as client:
                resp = await client.get(f"{clean_url}/openapi.json", timeout=5.0)
                resp.raise_for_status()
                schema = resp.json()
        except Exception as e:
            raise HTTPException(
                status_code=400,
                detail=f"Could not fetch {clean_url}/openapi.json automatically ({str(e)}). Paste your OpenAPI JSON manually or ensure your target server is running."
            )

    # 3. Generate edge-case payloads via Gemini Structured Outputs
    try:
        test_cases = generate_chaos_payloads(schema, max_cases=req.max_cases)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Gemini payload generation failed: {str(e)}")

    # 4. Stream execution results in real time via SSE
    return StreamingResponse(
        stream_chaos_run(clean_url, test_cases, concurrency=req.concurrency),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
        },
    )
