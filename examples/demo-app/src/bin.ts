#!/usr/bin/env node
import { startDemoAppServer } from './server.js';

const port = Number.parseInt(process.env.PORT ?? '3456', 10);
const instance = await startDemoAppServer({ host: '127.0.0.1', port });
console.log(`VeriPath demo app listening at ${instance.url}`);

const shutdown = async () => {
  await instance.close();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
