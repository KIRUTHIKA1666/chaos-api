# ChaosAPI — AI-Powered API Contract & Edge-Case Stress Tester

**ChaosAPI** is an automated negative-testing and resilience-benchmarking platform for REST APIs. Instead of testing only the "happy path," developers point ChaosAPI at an OpenAPI/Swagger specification. Google Gemini analyzes endpoint schemas to generate mutated edge-case payloads, fires them concurrently using asynchronous Python, and streams a real-time HTTP Resilience Report to a TypeScript dashboard.

---

## Why ChaosAPI?
* **Catches Unhandled `500` Crashes:** Identifies endpoints that throw `500 Internal Server Error` crashes instead of returning clean `400 Bad Request` or `422 Unprocessable Entity` validation errors.
* **Schema-Driven AI Mutation:** Uses **Gemini Structured Outputs (`google-genai` + Pydantic)** to generate targeted boundary values, type mismatches, missing required fields, Unicode/emoji strings, empty collections, and oversized payloads.
* **Real-Time SSE Streaming:** Streams every test execution result over **Server-Sent Events (SSE)** the millisecond it finishes, alongside live `Recharts` visualizations and one-click `cURL` reproduction commands.
* **Built-In Safety Guardrails:** Enforces strict `localhost` / `127.0.0.1` host validation and `asyncio.Semaphore` concurrency caps to prevent accidental denial-of-service traffic.

---

## Architecture

| Layer | Technology | Responsibility |
| :--- | :--- | :--- |
| **Frontend Dashboard** | TypeScript, React, Vite, Tailwind CSS, Recharts | OpenAPI ingestion, SSE stream parsing, Resilience Score KPIs, and one-click `cURL` crash reproduction |
| **Backend Orchestrator** | Python, FastAPI, Uvicorn | Schema fetching, localhost safety validation, and SSE streaming endpoint |
| **AI Fuzzing Engine** | Google Gemini (`gemini-3.5-flash-lite`), Pydantic | Parses OpenAPI 3.x specs into strictly typed edge-case test suites |
| **Async Stress Runner** | `httpx.AsyncClient`, `asyncio.Semaphore` | Concurrent request execution, latency benchmarking, and HTTP status grading |

---

## Local Setup & Quick Start

### 1. Clone the Repository
```bash
git clone https://github.com
cd chaos-api
```

### 2. Start the Backend Orchestrator & Test Target
```bash
cd backend
python -m venv venv
# Windows:
venv\Scripts\activate
# macOS/Linux:
source venv/bin/activate

pip install fastapi uvicorn[standard] google-genai pydantic httpx python-dotenv
```

Create a `backend/.env` file with your Gemini API key:
```env
GEMINI_API_KEY=your_gemini_api_key_here
```

Run the intentionally buggy target API (Port `8001`) and the ChaosAPI orchestrator (Port `8000`) in separate terminals:
```bash
# Terminal 1 (Test Target)
uvicorn buggy_target:app --port 8001 --reload

# Terminal 2 (ChaosAPI Server)
uvicorn main:app --port 8000 --reload
```

### 3. Start the Frontend Dashboard
```bash
cd frontend
npm install
npm run dev
```

Open **`http://localhost:5173`**, enter `http://127.0.0.1:8001` as the Target Base URL, and click **Launch Chaos Stress Test**.
