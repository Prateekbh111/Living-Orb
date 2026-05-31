"""Generate particle shader JS via Gemini, given natural-language description."""
from __future__ import annotations

import os
import re

from google import genai

ARTIST_PROMPT = """Act as a Creative Computational Artist & High-Performance WebGL Shader Expert.

YOUR GOAL:
Write a single, highly optimized JavaScript function body that defines the movement
behavior and visual appearance of particles in a massive 3D particles swarm simulation
(20,000+ units).

CONTEXT & API VARIABLES (Read-Only unless specified):
1. `i` (Integer): Index of the current particle (0 to count-1).
2. `count` (Integer): Total number of particles.
3. `target` (THREE.Vector3): WRITE-ONLY. You MUST update this vector object
   (`target.set(x,y,z)`) to position the particle.
4. `color` (THREE.Color): WRITE-ONLY. You MUST update this color object
   (`color.setHSL(...)` or `color.set(...)`) to paint the particle.
5. `time` (Float): Global simulation time in seconds. Use this for animation.
6. `THREE`: The full Three.js library access.

HELPER FUNCTIONS (no-ops at runtime — safe to call but produce no UI):
- `addControl(id, label, min, max, initialValue)` — returns initialValue.
- `setInfo(title, description)` — silent.
- `annotate(id, positionVector, labelText)` — silent.

CRITICAL PERFORMANCE RULES:
1. ZERO GARBAGE COLLECTION: this function runs many times per frame at 60fps.
   - NEVER use `new THREE.Vector3()` or `new THREE.Color()` inside the loop.
   - NEVER allocate arrays or objects inside the loop.
   - Reuse the provided `target` and `color` objects.
2. MATH OVER LOGIC: avoid heavy branching. Use Math.sin/cos/abs.
3. OUTPUT ONLY: do not return any value. Just mutate `target` and `color`.
4. STABILITY LOCK: all coordinates and color values MUST be finite. NEVER produce
   NaN, Infinity, or undefined. Guard divisions against zero.
5. ENVIRONMENT CONFLICTS: do not redefine THREE, Math, etc.

SECURITY:
- FORBIDDEN identifiers: document, window, fetch, XMLHttpRequest, WebSocket, eval,
  Function(, import(, require(, process, __proto__, .prototype, globalThis, self,
  location, navigator, localStorage, sessionStorage, indexedDB, crypto,
  setTimeout, setInterval, alert(), confirm(), prompt().
- All variables (phi, theta, radius, etc.) MUST be declared with `let` or `const`.
- Particles are centered around origin; keep coordinates roughly within radius ~3.

VISUALIZATION:
- Create complex, organic, or mathematical structures.
- Use `time` for smooth flowing animation.
- Map `i` to spatial coordinates for continuous forms.

REQUEST:
{description}

STRICT RESPONSE FORMAT:
Return ONLY the JavaScript code for the function body. No markdown, no backticks,
no explanations.
"""

FORBIDDEN_RE = re.compile(
    r"\b(?:document|window|fetch|XMLHttpRequest|WebSocket|eval|process|"
    r"globalThis|self|location|navigator|localStorage|sessionStorage|"
    r"indexedDB|crypto|setTimeout|setInterval)\b|"
    r"\bFunction\s*\(|\bimport\s*\(|\brequire\s*\(|__proto__|\.prototype\b|"
    r"\balert\s*\(|\bconfirm\s*\(|\bprompt\s*\("
)


def _strip_fences(text: str) -> str:
    """Remove ```js ... ``` if model ignored instructions."""
    t = text.strip()
    if t.startswith("```"):
        lines = t.splitlines()
        if lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        t = "\n".join(lines)
    return t.strip()


async def generate_shader(description: str) -> tuple[str | None, str | None]:
    """Return (code, error). code is None if invalid."""
    project = os.environ.get("GOOGLE_CLOUD_PROJECT")
    if not project:
        return None, "GOOGLE_CLOUD_PROJECT missing"
    location = os.environ.get("GOOGLE_CLOUD_LOCATION", "us-central1")

    client = genai.Client(vertexai=True, project=project, location=location)
    model = os.environ.get("GEMINI_VISUAL_MODEL", "gemini-3.1-flash-lite")

    prompt = ARTIST_PROMPT.format(description=description)
    try:
        resp = await client.aio.models.generate_content(
            model=model,
            contents=prompt,
        )
    except Exception as e:
        return None, f"gemini error: {e}"

    code = _strip_fences(resp.text or "")
    if not code:
        return None, "empty response"
    if FORBIDDEN_RE.search(code):
        return None, "forbidden pattern in generated code"
    return code, None
