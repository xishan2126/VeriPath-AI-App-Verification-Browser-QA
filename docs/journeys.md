# Journey DSL Reference (`version: 1`)

VeriPath journeys are intentionally small, deterministic sequences of browser steps validated with Zod.

## Supported Steps

- `open: "/path"` — Navigate to a path or URL allowed by `project.allowedOrigins`.
- `click: <selector>` — Click an element.
- `fill: { target: <selector>, value: "..." }` — Fill an input; supports `${ENV_VAR}` runtime substitution.
- `select: { target: <selector>, value: "..." }` — Select an option.
- `check: <selector>` / `uncheck: <selector>` — Toggle checkboxes.
- `press: { target?: <selector>, key: "Enter" }` — Press a keyboard key.
- `waitFor: { visible?: <selector>, hidden?: <selector>, url?: "...", timeoutMs?: 5000 }` — Wait explicitly for element/URL state.
- `expect:`
  - `url: "/dashboard"`
  - `visible: <selector>`
  - `hidden: <selector>`
  - `text: "Confirmation"` or `{ target: <selector>, contains: "Confirmation" }`
  - `status: 200` or `response: { url: "/api/projects", status: 201 }`
  - `noHorizontalOverflow: true`
  - `a11y: { impacts: [critical, serious], failOnViolation: true }`

## Selectors

Use object selectors for stability:

- `{ role: "button", name: "Sign in" }`
- `{ label: "Email" }`
- `{ placeholder: "you@example.com" }`
- `{ text: "Create project" }`
- `{ testId: "submit-btn" }`
- `{ css: "main h1" }`

Or string shorthands: `"main"`, `"Email is required"`, `"testid:submit-btn"`, `"label:Email"`.
