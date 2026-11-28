# MCP Server Guide

VeriPath includes a stdio MCP server built with the official `@modelcontextprotocol/sdk` (`McpServer` + `StdioServerTransport`).

## Running the Server

```bash
node apps/cli/dist/bin.js mcp
```

Or via the `veripath-mcp` binary inside `@veripath/mcp`.

## Example Stdio Client Config

```json
{
  "mcpServers": {
    "veripath": {
      "command": "node",
      "args": ["apps/cli/dist/bin.js", "mcp"],
      "env": {
        "VERIPATH_CONFIG": "veripath.config.yml"
      }
    }
  }
}
```

## Tools and Safety Boundaries

| Tool | Safety Boundary |
|---|---|
| `veripath_doctor` | Read-only environment and config check |
| `veripath_discover` | Read-only static source scan |
| `veripath_list_journeys` | Read-only config listing |
| `veripath_run_journey` | Runs only configured journey IDs against allowed origins |
| `veripath_run_smoke` | Runs only named profiles in config |
| `veripath_get_run` | Read-only run summary lookup |
| `veripath_get_failure` | Redacted, paginated failure evidence (`limit <= 50`) |
| `veripath_compare_runs` | Read-only comparison between stored runs |
| `veripath_export_playwright` | Requires `confirmWrite: true` and confines writes to project root |

No arbitrary shell execution tool is exposed.
