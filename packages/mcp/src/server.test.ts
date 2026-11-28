import { describe, expect, it } from 'vitest';
import { createVeripathMcpServer } from './server.js';

describe('MCP server', () => {
  it('constructs McpServer cleanly without shell execution tools', () => {
    const server = createVeripathMcpServer({ projectRoot: process.cwd() });
    expect(server).toBeDefined();
    // Ensure internal registered tools map does not expose any shell tool
    const registered = (server as unknown as { _registeredTools?: Record<string, unknown> })
      ._registeredTools;
    if (registered) {
      const names = Object.keys(registered);
      expect(names).toContain('veripath_doctor');
      expect(names).toContain('veripath_discover');
      expect(names).toContain('veripath_list_journeys');
      expect(names).toContain('veripath_run_journey');
      expect(names).toContain('veripath_run_smoke');
      expect(names).toContain('veripath_get_run');
      expect(names).toContain('veripath_get_failure');
      expect(names).toContain('veripath_compare_runs');
      expect(names).toContain('veripath_export_playwright');
      expect(names.some((n) => n.includes('shell') || n.includes('exec'))).toBe(false);
    }
  });
});
