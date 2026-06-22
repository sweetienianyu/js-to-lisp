#!/usr/bin/env node
// REPL - Read-Eval-Print Loop for the Lisp interpreter
import * as readline from 'node:readline';
import { createInterpreter, evalString, formatLisp } from './index.js';
import { LispError, NIL } from './types.js';
import { parse } from './parser.js';
import { evalExpr } from './evaluator.js';

const env = createInterpreter();

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: 'CL-USER> ',
});

console.log('Common Lisp Interpreter (JavaScript implementation)');
console.log('Type (quit) or Ctrl+D to exit.');
console.log('');

rl.prompt();

let buffer = '';
let parenDepth = 0;

rl.on('line', (line) => {
  buffer += (buffer ? '\n' : '') + line;

  // Count parentheses to check if expression is complete
  for (const ch of line) {
    if (ch === '(') parenDepth++;
    else if (ch === ')') parenDepth--;
  }

  // Check for quit
  const trimmed = buffer.trim().toLowerCase();
  if (trimmed === '(quit)' || trimmed === '(exit)') {
    rl.close();
    return;
  }

  // If parentheses are balanced, try to evaluate
  if (parenDepth <= 0) {
    try {
      const expressions = parse(buffer);
      for (const expr of expressions) {
        const result = evalExpr(expr, env);
        // Print result unless it's NIL from a defun/defvar/defmacro (which returns the name)
        // Always print the result
        console.log(formatLisp(result, true));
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
    }
    buffer = '';
    parenDepth = 0;
    rl.setPrompt('CL-USER> ');
  } else {
    rl.setPrompt('... ');
  }

  rl.prompt();
});

rl.on('close', () => {
  console.log('\nBye!');
  process.exit(0);
});
