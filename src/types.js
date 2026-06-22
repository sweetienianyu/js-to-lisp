// Core data types for the Lisp interpreter

// Symbol type - represents Lisp symbols
export class Symbol {
  constructor(name) {
    this.name = name;
  }

  toString() {
    return this.name;
  }

  equals(other) {
    return other instanceof Symbol && this.name === other.name;
  }
}

// Symbol interning cache
const symbolTable = new Map();

export function intern(name) {
  if (!symbolTable.has(name)) {
    symbolTable.set(name, new Symbol(name));
  }
  return symbolTable.get(name);
}

// Pre-interned common symbols
export const S = {
  NIL: intern('nil'),
  T: intern('t'),
  QUOTE: intern('quote'),
  FUNCTION: intern('function'),
  LAMBDA: intern('lambda'),
  LET: intern('let'),
  LET_STAR: intern('let*'),
  IF: intern('if'),
  COND: intern('cond'),
  WHEN: intern('when'),
  UNLESS: intern('unless'),
  DEFUN: intern('defun'),
  DEFVAR: intern('defvar'),
  DEFPARAMETER: intern('defparameter'),
  DEFMACRO: intern('defmacro'),
  SETQ: intern('setq'),
  SETF: intern('setf'),
  PROGN: intern('progn'),
  PROG1: intern('prog1'),
  PROG2: intern('prog2'),
  LOOP: intern('loop'),
  DO: intern('do'),
  DOLIST: intern('dolist'),
  DOTIMES: intern('dotimes'),
  BLOCK: intern('block'),
  RETURN_FROM: intern('return-from'),
  RETURN: intern('return'),
  TAGBODY: intern('tagbody'),
  GO: intern('go'),
  AND: intern('and'),
  OR: intern('or'),
  NOT: intern('not'),
  CASE: intern('case'),
  ECASE: intern('ecase'),
  COND_ELSE: intern('otherwise'),
  MULTIPLE_VALUE_BIND: intern('multiple-value-bind'),
  MULTIPLE_VALUE_LIST: intern('multiple-value-list'),
  VALUES: intern('values'),
  VALUES_LIST: intern('values-list'),
  FUNCALL: intern('funcall'),
  APPLY: intern('apply'),
  FUNCTION_QUOTE: intern('function'),
  DEFSTRUCT: intern('defstruct'),
  DEFTYPE: intern('deftype'),
  DEFCLASS: intern('defclass'),
  DEFMETHOD: intern('defmethod'),
  DEFGENERIC: intern('defgeneric'),
  WITH_OPEN_FILE: intern('with-open-file'),
  UNWIND_PROTECT: intern('unwind-protect'),
  CATCH: intern('catch'),
  THROW: intern('throw'),
  EVAL: intern('eval'),
  THE: intern('the'),
  DECLARE: intern('declare'),
  IGNORABLE: intern('ignorable'),
  IGNORE: intern('ignore'),
};

// Cons cell - the fundamental list building block
export class Cons {
  constructor(car, cdr) {
    this.car = car;
    this.cdr = cdr;
  }

  toString() {
    return formatCons(this);
  }
}

// The empty list / nil
export const NIL = S.NIL;

// True value
export const T = S.T;

// Character type
export class Char {
  constructor(code) {
    this.code = code;
  }

  toString() {
    return `#\\${String.fromCodePoint(this.code)}`;
  }

  equals(other) {
    return other instanceof Char && this.code === other.code;
  }
}

// Function/closure type
export class Lambda {
  constructor(params, body, env, name = null, isMacro = false) {
    this.params = params; // array of {name, type} where type is 'required', 'optional', 'rest', 'key'
    this.body = body; // array of expressions
    this.env = env;
    this.name = name;
    this.isMacro = isMacro;
  }

  toString() {
    return this.name ? `#<FUNCTION ${this.name}>` : '#<ANONYMOUS-FUNCTION>';
  }
}

// Built-in function type
export class BuiltinFunction {
  constructor(fn, name) {
    this.fn = fn;
    this.name = name;
  }

  toString() {
    return `#<BUILTIN ${this.name}>`;
  }
}

// Multiple values container
export class Values {
  constructor(values) {
    this.values = values;
  }
}

// Control flow signals
export class ReturnFromSignal {
  constructor(blockName, value) {
    this.blockName = blockName;
    this.value = value;
  }
}

export class GoSignal {
  constructor(tag) {
    this.tag = tag;
  }
}

export class ThrowSignal {
  constructor(tag, value) {
    this.tag = tag;
    this.value = value;
  }
}

// Lisp error type
export class LispError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LispError';
  }
}

// Condition type for the condition system
export class Condition {
  constructor(type, data = {}) {
    this.type = type;
    this.data = data;
  }
}

// === Helper functions for working with Lisp data ===

// Check if a value is nil (empty list / false)
export function isNil(x) {
  return x === NIL || x === S.NIL;
}

// Check if a value is truthy (everything except nil)
export function isTruthy(x) {
  return !isNil(x);
}

// Check if something is a list (cons or nil)
export function isList(x) {
  return x === NIL || x instanceof Cons;
}

// Check if something is a proper list (ends in nil)
export function isProperList(x) {
  while (x instanceof Cons) {
    x = x.cdr;
  }
  return x === NIL;
}

// Convert JS array to Lisp list
export function toList(arr) {
  let result = NIL;
  for (let i = arr.length - 1; i >= 0; i--) {
    result = new Cons(arr[i], result);
  }
  return result;
}

// Convert Lisp list to JS array
export function toArray(list) {
  const result = [];
  while (list instanceof Cons) {
    result.push(list.car);
    list = list.cdr;
  }
  return result;
}

// Get the length of a proper list
export function listLength(list) {
  let len = 0;
  while (list instanceof Cons) {
    len++;
    list = list.cdr;
  }
  return len;
}

// car and cdr
export function car(x) {
  if (x instanceof Cons) return x.car;
  if (isNil(x)) return NIL;
  throw new LispError(`CAR of non-list: ${formatLisp(x)}`);
}

export function cdr(x) {
  if (x instanceof Cons) return x.cdr;
  if (isNil(x)) return NIL;
  throw new LispError(`CDR of non-list: ${formatLisp(x)}`);
}

// cons
export function cons(a, b) {
  return new Cons(a, b);
}

// Format a Lisp value for display
export function formatLisp(x, readable = true) {
  if (x === NIL || x === S.NIL) return 'NIL';
  if (x === T || x === S.T) return 'T';
  if (x instanceof Symbol) return x.name;
  if (typeof x === 'number') {
    if (Number.isInteger(x)) return x.toString();
    return x.toString();
  }
  if (typeof x === 'string') {
    return readable ? `"${x.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"` : x;
  }
  if (x instanceof Cons) return formatCons(x, readable);
  if (x instanceof Char) {
    const ch = String.fromCodePoint(x.code);
    const names = { ' ': 'Space', '\n': 'Newline', '\t': 'Tab', '\r': 'Return' };
    return `#\\${names[ch] || ch}`;
  }
  if (x instanceof Lambda || x instanceof BuiltinFunction) return x.toString();
  if (x === true) return 'T';
  if (x === false) return 'NIL';
  if (x === null) return 'NIL';
  if (x === undefined) return 'NIL';
  if (typeof x === 'function') return '#<FUNCTION>';
  if (x instanceof Values) {
    return x.values.map(v => formatLisp(v, readable)).join('; ');
  }
  if (x instanceof Map) {
    return '#<HASH-TABLE>';
  }
  if (Array.isArray(x)) {
    return `#(${x.map(v => formatLisp(v, readable)).join(' ')})`;
  }
  return String(x);
}

function formatCons(cons, readable = true) {
  const parts = [];
  let current = cons;
  while (current instanceof Cons) {
    parts.push(formatLisp(current.car, readable));
    current = current.cdr;
  }
  if (current === NIL) {
    return `(${parts.join(' ')})`;
  }
  // Improper list
  return `(${parts.join(' ')} . ${formatLisp(current, readable)})`;
}

// Check if two Lisp values are equal (eq)
export function lispEq(a, b) {
  if (a === b) return true;
  if (a instanceof Symbol && b instanceof Symbol) return a.name === b.name;
  if (a instanceof Char && b instanceof Char) return a.code === b.code;
  if (typeof a === 'number' && typeof b === 'number') {
    // eq on numbers is implementation-defined; we'll say small ints are eq
    if (Number.isInteger(a) && Number.isInteger(b) && a === b) return true;
    return false;
  }
  return false;
}

// Check if two Lisp values are equal (eql)
export function lispEql(a, b) {
  if (lispEq(a, b)) return true;
  if (typeof a === 'number' && typeof b === 'number') return a === b;
  if (typeof a === 'string' && typeof b === 'string') return a === b;
  if (a instanceof Char && b instanceof Char) return a.code === b.code;
  return false;
}

// Check if two Lisp values are equal (equal)
export function lispEqual(a, b) {
  if (lispEql(a, b)) return true;
  if (a instanceof Cons && b instanceof Cons) {
    return lispEqual(a.car, b.car) && lispEqual(a.cdr, b.cdr);
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((x, i) => lispEqual(x, b[i]));
  }
  return false;
}
