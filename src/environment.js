// Environment - manages variable bindings and scoping
import { Symbol, intern, LispError, NIL } from './types.js';

export class Environment {
  constructor(parent = null, name = null) {
    this.vars = new Map();
    this.parent = parent;
    this.name = name;
  }

  // Look up a symbol, searching up the scope chain
  lookup(symbol) {
    if (symbol instanceof Symbol) {
      let env = this;
      while (env) {
        if (env.vars.has(symbol.name)) {
          return env.vars.get(symbol.name);
        }
        env = env.parent;
      }
      throw new LispError(`Unbound variable: ${symbol.name}`);
    }
    throw new LispError(`Cannot lookup non-symbol: ${symbol}`);
  }

  // Look up a symbol by name
  lookupByName(name) {
    let env = this;
    while (env) {
      if (env.vars.has(name)) {
        return env.vars.get(name);
      }
      env = env.parent;
    }
    throw new LispError(`Unbound variable: ${name}`);
  }

  // Define a new variable in this environment
  define(symbol, value) {
    const name = symbol instanceof Symbol ? symbol.name : symbol;
    this.vars.set(name, value);
    return value;
  }

  // Set an existing variable (searches up the chain)
  set(symbol, value) {
    const name = symbol instanceof Symbol ? symbol.name : symbol;
    let env = this;
    while (env) {
      if (env.vars.has(name)) {
        env.vars.set(name, value);
        return value;
      }
      env = env.parent;
    }
    // In Common Lisp, setq on unbound variable creates it in global scope
    // But we'll be strict and require defvar first
    throw new LispError(`Unbound variable: ${name}`);
  }

  // Set or create in global scope
  setGlobal(symbol, value) {
    const name = symbol instanceof Symbol ? symbol.name : symbol;
    let env = this;
    // Find the global (top-level) environment
    while (env.parent) {
      env = env.parent;
    }
    env.vars.set(name, value);
    return value;
  }

  // Check if a symbol is bound
  isBound(symbol) {
    const name = symbol instanceof Symbol ? symbol.name : symbol;
    let env = this;
    while (env) {
      if (env.vars.has(name)) {
        return true;
      }
      env = env.parent;
    }
    return false;
  }

  // Create a child environment
  createChild(name = null) {
    return new Environment(this, name);
  }

  // Get the global environment
  global() {
    let env = this;
    while (env.parent) {
      env = env.parent;
    }
    return env;
  }
}

// Create the global environment with standard bindings
export function createGlobalEnvironment() {
  const env = new Environment(null, 'global');
  return env;
}
