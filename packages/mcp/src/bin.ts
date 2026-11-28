#!/usr/bin/env node
import { startVeripathMcpStdioServer } from './server.js';

const configFile = process.env.VERIPATH_CONFIG ?? 'veripath.config.yml';
startVeripathMcpStdioServer(process.cwd(), configFile).catch((err) => {
  console.error('VeriPath MCP server failed:', err);
  process.exit(1);
});
