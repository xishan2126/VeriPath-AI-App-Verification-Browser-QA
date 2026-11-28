import { describe, expect, it } from 'vitest';
import { ConfigValidationError, parseConfigYaml } from './config.js';

const BASE_YAML = `
version: 1
project:
  name: test-app
  baseUrl: http://127.0.0.1:3000
journeys:
  - id: home
    title: Home renders
    steps:
      - open: /
      - expect:
          visible: main
`;

describe('parseConfigYaml', () => {
  it('parses a valid config and populates defaults', () => {
    const cfg = parseConfigYaml(BASE_YAML, { projectRoot: process.cwd() });
    expect(cfg.version).toBe(1);
    expect(cfg.project.targetOrigin).toBe('http://127.0.0.1:3000');
    expect(cfg.project.allowedOrigins).toEqual(['http://127.0.0.1:3000']);
    expect(cfg.journeys).toHaveLength(1);
    expect(cfg.configHash).toHaveLength(16);
  });

  it('rejects unsupported schema versions', () => {
    const bad = BASE_YAML.replace('version: 1', 'version: 2');
    expect(() => parseConfigYaml(bad, { projectRoot: process.cwd() })).toThrow(
      ConfigValidationError,
    );
  });

  it('rejects unknown top-level fields', () => {
    const bad = `${BASE_YAML}\nunknownTopLevelKey: true\n`;
    expect(() => parseConfigYaml(bad, { projectRoot: process.cwd() })).toThrow(
      ConfigValidationError,
    );
  });

  it('rejects duplicate journey IDs', () => {
    const bad = `${BASE_YAML}
  - id: home
    title: Duplicate home
    steps:
      - open: /
`;
    expect(() => parseConfigYaml(bad, { projectRoot: process.cwd() })).toThrow(
      /Duplicate journey id/,
    );
  });

  it('rejects invalid step shapes', () => {
    const bad = `
version: 1
project:
  name: test-app
  baseUrl: http://127.0.0.1:3000
journeys:
  - id: bad-step
    title: Bad step
    steps:
      - evalJs: "alert(1)"
`;
    expect(() => parseConfigYaml(bad, { projectRoot: process.cwd() })).toThrow(
      ConfigValidationError,
    );
  });

  it('rejects remote targets without explicit authorization acknowledgement', () => {
    const bad = `
version: 1
project:
  name: prod-app
  baseUrl: https://staging.example.com
journeys:
  - id: home
    title: Home
    steps:
      - open: /
`;
    expect(() => parseConfigYaml(bad, { projectRoot: process.cwd() })).toThrow(/allowRemoteTarget/);
  });

  it('accepts remote targets only when both allowRemoteTarget and authorizedTargetAcknowledgement are true', () => {
    const ok = `
version: 1
project:
  name: staging-app
  baseUrl: https://staging.example.com
  allowRemoteTarget: true
  authorizedTargetAcknowledgement: true
journeys:
  - id: home
    title: Home
    steps:
      - open: /
`;
    const cfg = parseConfigYaml(ok, { projectRoot: process.cwd() });
    expect(cfg.project.targetOrigin).toBe('https://staging.example.com');
  });

  it('rejects profiles referencing unknown journeys', () => {
    const bad = `${BASE_YAML}
profiles:
  smoke:
    journeys: [non-existent]
`;
    expect(() => parseConfigYaml(bad, { projectRoot: process.cwd() })).toThrow(/unknown journey/);
  });
});
