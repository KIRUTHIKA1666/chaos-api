import os
import json
from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field
from google import genai
from google.genai import types
from dotenv import load_dotenv

load_dotenv()

client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))

class KeyValuePair(BaseModel):
    key: str
    value: str

class ChaosTestCase(BaseModel):
    test_name: str = Field(description="Short descriptive name of the edge-case test")
    category: str = Field(
        description="One of: Boundary Value, Type Mismatch, Missing Field, Unicode/Emoji, Oversized Input, Empty Collection"
    )
    endpoint: str = Field(description="Exact API path, e.g., /api/calculate-discount")
    method: str = Field(description="HTTP method in uppercase, e.g., POST, GET")
    headers_list: List[KeyValuePair] = Field(default_factory=list)
    query_params_list: List[KeyValuePair] = Field(default_factory=list)
    body_json: Optional[str] = Field(
        default=None,
        description="Valid JSON string representing the mutated request body payload, or null for GET requests"
    )
    expected_safe_status: List[int] = Field(
        default=[400, 422],
        description="HTTP status codes expected from a resilient API that properly validates bad inputs"
    )

    @property
    def headers(self) -> Dict[str, str]:
        return {item.key: item.value for item in self.headers_list}

    @property
    def query_params(self) -> Dict[str, Any]:
        return {item.key: item.value for item in self.query_params_list}

class ChaosTestSuite(BaseModel):
    test_cases: List[ChaosTestCase]

def generate_chaos_payloads(openapi_schema: Dict[str, Any], max_cases: int = 25) -> List[ChaosTestCase]:
    """Uses Gemini Structured Outputs to mutate OpenAPI endpoint schemas into edge-case tests."""
    prompt = f"""
    You are a senior QA reliability engineer performing defensive API contract and input-validation testing.
    Analyze the following OpenAPI 3.x specification and generate {max_cases} diverse, non-destructive edge-case test payloads across its endpoints.

    Focus on testing whether the API cleanly rejects invalid inputs with HTTP 400 or 422 instead of crashing with HTTP 500:
    1. Boundary Values: 0, 100, -1, -999999, huge numbers, empty strings "".
    2. Type Mismatches: sending a string where an int/float is expected, null for required fields, object instead of array.
    3. Missing Fields: omitting required JSON keys or sending an empty JSON object {{}}.
    4. Unicode & Encoding: emojis ("🚀🔥💀"), multi-byte characters, whitespace-only strings ("   ").
    5. Empty Collections & Format Traps: empty lists [], strings missing expected delimiters (like coupon codes without hyphens).
    6. Oversized Strings: a 5000-character string to test buffer/field limits safely.

    Rules:
    - Do NOT generate destructive OS commands, actual exploit shellcode, or massive multi-megabyte blobs.
    - Keep `body_json` as a valid, parseable JSON string (or null if the endpoint takes no body).
    - Match the exact endpoint paths and HTTP methods from the schema.

    OpenAPI Schema:
    {json.dumps(openapi_schema, indent=2)}
    """

    response = client.models.generate_content(
        model="gemini-3.5-flash-lite",
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=ChaosTestSuite,
            temperature=0.4,
        ),
    )

    suite = ChaosTestSuite.model_validate_json(response.text)
    return suite.test_cases
