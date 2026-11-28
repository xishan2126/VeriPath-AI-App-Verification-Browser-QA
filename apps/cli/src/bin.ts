#!/usr/bin/env node
import { createCliProgram } from './program.js';

const program = createCliProgram();
program.parseAsync(process.argv).catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
