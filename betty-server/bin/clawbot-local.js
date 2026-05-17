#!/usr/bin/env node
import { runCli } from '../src/cli/main.js';

runCli().catch((error) => {
  console.error('Fatal CLI error:', error.message);
  process.exit(1);
});
