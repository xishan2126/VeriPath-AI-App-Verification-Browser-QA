# Research & Positioning Notes

VeriPath focuses on deterministic, local-first verification of real user journeys for AI-assisted and human-built web apps:

- **Deterministic replay without LLM runtime dependencies:** Core checks run locally using Playwright and structured YAML journeys without requiring an AI API key.
- **Evidence-first debugging:** Failures preserve step context, screenshots, Playwright traces, console errors, and HTTP 4xx/5xx metadata in a SHA-256 verified bundle.
- **Agent-friendly via MCP:** Coding agents consume structured, redacted failure evidence and re-run configured journeys after fixes instead of guessing or weakening assertions.
