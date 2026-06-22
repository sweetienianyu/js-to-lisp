// Main entry point for the Lisp interpreter
import { createGlobalEnvironment } from './environment.js';
import { registerStdlib } from './stdlib.js';
import { evalExpr } from './evaluator.js';
import { parse } from './parser.js';
import { formatLisp, NIL, Values } from './types.js';

// Create and initialize the global environment
export function createInterpreter() {
  const env = createGlobalEnvironment();
  registerStdlib(env);
  return env;
}

// Evaluate a Lisp string
export function evalString(input, env) {
  const expressions = parse(input);
  let result = NIL;
  for (const expr of expressions) {
    result = evalExpr(expr, env);
  }
  // Unwrap Values to primary value
  if (result instanceof Values) {
    return result.values[0] ?? NIL;
  }
  return result;
}

// Evaluate a single expression
export function evalExpression(expr, env) {
  return evalExpr(expr, env);
}

// Parse a Lisp string (exposed for testing)
export function parseLisp(input) {
  return parse(input);
}

// Format a Lisp value for output
export function format(value) {
  return formatLisp(value, true);
}

export { evalExpr, parse, formatLisp };
