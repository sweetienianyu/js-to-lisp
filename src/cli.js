#!/usr/bin/env node
// CLI - Command-line interface for evaluating Lisp files
import { readFileSync } from 'node:fs';
import { createInterpreter, evalString, formatLisp } from './index.js';
import { LispError } from './types.js';
import { parse } from './parser.js';
import { evalExpr } from './evaluator.js';

const args = process.argv.slice(2);

if (args.length === 0) {
  console.error('Usage: jslisp <file.lisp> [args...]');
  console.error('       jslisp -e "<expression>"');
  process.exit(1);
}

const env = createInterpreter();

// Handle -e flag for evaluating expressions
if (args[0] === '-e' || args[0] === '--eval') {
  if (args.length < 2) {
    console.error('Error: no expression provided');
    process.exit(1);
  }
  try {
    const result = evalString(args[1], env);
    console.log(formatLisp(result, true));
  } catch (e) {
    console.error(`Error: ${e.message}`);
    if (process.env.DEBUG) {
      console.error(e.stack);
    }
    process.exit(1);
  }
  process.exit(0);
}

// Load and evaluate a file
const filename = args[0];
try {
  const source = readFileSync(filename, 'utf-8');
  const expressions = parse(source);
  for (const expr of expressions) {
    evalExpr(expr, env);
  }
} catch (e) {
  if (e instanceof LispError) {
    console.error(`Error: ${e.message}`);
  } else {
    console.error(`Error: ${e.message}`);
    if (process.env.DEBUG) {
      console.error(e.stack);
    }
  }
  process.exit(1);
}
