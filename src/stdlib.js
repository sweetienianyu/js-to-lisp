// Standard Library - built-in functions for Common Lisp
import {
  Symbol, intern, S, Cons, NIL, T, Char, Lambda, BuiltinFunction,
  Values, LispError, isNil, isTruthy, isList, isProperList,
  toList, toArray, listLength, car, cdr, cons, formatLisp,
  lispEq, lispEql, lispEqual
} from './types.js';
import { Environment } from './environment.js';
import { evalExpr, applyFunction, applyMacro } from './evaluator.js';
import { parseOne } from './parser.js';

// Helper to define a builtin function
function defun(env, name, fn) {
  env.global().define(name.toUpperCase(), new BuiltinFunction(fn, name.toUpperCase()));
}

// Helper to convert JS value to Lisp truth value
function toBool(x) {
  return x ? T : NIL;
}

// Helper to check if something is a number
function isNumber(x) {
  return typeof x === 'number' && !isNaN(x);
}

// Helper to check if something is an integer
function isInteger(x) {
  return typeof x === 'number' && Number.isInteger(x);
}

// Register all standard library functions
export function registerStdlib(env) {
  // === Arithmetic ===

  defun(env, '+', (args) => {
    let result = 0;
    for (const a of args) {
      if (!isNumber(a)) throw new LispError(`+: not a number: ${formatLisp(a)}`);
      result += a;
    }
    return result;
  });

  defun(env, '-', (args) => {
    if (args.length === 0) return 0;
    if (args.length === 1) {
      if (!isNumber(args[0])) throw new LispError(`-: not a number: ${formatLisp(args[0])}`);
      return -args[0];
    }
    let result = args[0];
    if (!isNumber(result)) throw new LispError(`-: not a number: ${formatLisp(result)}`);
    for (let i = 1; i < args.length; i++) {
      if (!isNumber(args[i])) throw new LispError(`-: not a number: ${formatLisp(args[i])}`);
      result -= args[i];
    }
    return result;
  });

  defun(env, '*', (args) => {
    let result = 1;
    for (const a of args) {
      if (!isNumber(a)) throw new LispError(`*: not a number: ${formatLisp(a)}`);
      result *= a;
    }
    return result;
  });

  defun(env, '/', (args) => {
    if (args.length === 0) return 1;
    if (args.length === 1) {
      if (!isNumber(args[0])) throw new LispError(`/: not a number: ${formatLisp(args[0])}`);
      if (args[0] === 0) throw new LispError('division by zero');
      return 1 / args[0];
    }
    let result = args[0];
    if (!isNumber(result)) throw new LispError(`/: not a number: ${formatLisp(result)}`);
    for (let i = 1; i < args.length; i++) {
      if (!isNumber(args[i])) throw new LispError(`/: not a number: ${formatLisp(args[i])}`);
      if (args[i] === 0) throw new LispError('division by zero');
      result /= args[i];
    }
    // If all inputs are integers and result is integer, return integer
    if (args.every(isInteger) && Number.isInteger(result)) {
      return result;
    }
    return result;
  });

  defun(env, '1+', (args) => {
    if (!isNumber(args[0])) throw new LispError(`1+: not a number: ${formatLisp(args[0])}`);
    return args[0] + 1;
  });

  defun(env, '1-', (args) => {
    if (!isNumber(args[0])) throw new LispError(`1-: not a number: ${formatLisp(args[0])}`);
    return args[0] - 1;
  });

  defun(env, 'mod', (args) => {
    const [a, b] = args;
    if (!isNumber(a) || !isNumber(b)) throw new LispError('MOD: not a number');
    return ((a % b) + b) % b;
  });

  defun(env, 'rem', (args) => {
    const [a, b] = args;
    if (!isNumber(a) || !isNumber(b)) throw new LispError('REM: not a number');
    return a % b;
  });

  defun(env, 'floor', (args) => {
    const [a, b] = args.length >= 2 ? args : [args[0], 1];
    if (!isNumber(a) || !isNumber(b)) throw new LispError('FLOOR: not a number');
    const q = Math.floor(a / b);
    const r = a - q * b;
    return new Values([q, r]);
  });

  defun(env, 'ceiling', (args) => {
    const [a, b] = args.length >= 2 ? args : [args[0], 1];
    if (!isNumber(a) || !isNumber(b)) throw new LispError('CEILING: not a number');
    const q = Math.ceil(a / b);
    const r = a - q * b;
    return new Values([q, r]);
  });

  defun(env, 'truncate', (args) => {
    const [a, b] = args.length >= 2 ? args : [args[0], 1];
    if (!isNumber(a) || !isNumber(b)) throw new LispError('TRUNCATE: not a number');
    const q = Math.trunc(a / b);
    const r = a - q * b;
    return new Values([q, r]);
  });

  defun(env, 'round', (args) => {
    const [a, b] = args.length >= 2 ? args : [args[0], 1];
    if (!isNumber(a) || !isNumber(b)) throw new LispError('ROUND: not a number');
    const q = Math.round(a / b);
    const r = a - q * b;
    return new Values([q, r]);
  });

  defun(env, 'abs', (args) => {
    if (!isNumber(args[0])) throw new LispError('ABS: not a number');
    return Math.abs(args[0]);
  });

  defun(env, 'max', (args) => {
    if (args.length === 0) throw new LispError('MAX: requires at least one argument');
    return Math.max(...args);
  });

  defun(env, 'min', (args) => {
    if (args.length === 0) throw new LispError('MIN: requires at least one argument');
    return Math.min(...args);
  });

  defun(env, 'sqrt', (args) => Math.sqrt(args[0]));
  defun(env, 'expt', (args) => Math.pow(args[0], args[1]));
  defun(env, 'exp', (args) => Math.exp(args[0]));
  defun(env, 'log', (args) => args.length >= 2 ? Math.log(args[0]) / Math.log(args[1]) : Math.log(args[0]));
  defun(env, 'sin', (args) => Math.sin(args[0]));
  defun(env, 'cos', (args) => Math.cos(args[0]));
  defun(env, 'tan', (args) => Math.tan(args[0]));
  defun(env, 'asin', (args) => Math.asin(args[0]));
  defun(env, 'acos', (args) => Math.acos(args[0]));
  defun(env, 'atan', (args) => args.length >= 2 ? Math.atan2(args[0], args[1]) : Math.atan(args[0]));
  defun(env, 'sinh', (args) => Math.sinh(args[0]));
  defun(env, 'cosh', (args) => Math.cosh(args[0]));
  defun(env, 'tanh', (args) => Math.tanh(args[0]));
  defun(env, 'gcd', (args) => {
    const gcd2 = (a, b) => b === 0 ? Math.abs(a) : gcd2(b, a % b);
    return args.reduce((acc, x) => gcd2(acc, x), 0);
  });
  defun(env, 'lcm', (args) => {
    if (args.length === 0) return 1;
    const lcm2 = (a, b) => Math.abs(a * b) / (() => { const g = (x, y) => y === 0 ? x : g(y, x % y); return g(a, b); })();
    return args.reduce(lcm2);
  });
  defun(env, 'signum', (args) => {
    const x = args[0];
    if (x > 0) return 1;
    if (x < 0) return -1;
    return 0;
  });

  // === Comparison ===

  defun(env, '=', (args) => {
    for (let i = 1; i < args.length; i++) {
      if (args[i - 1] !== args[i]) return NIL;
    }
    return T;
  });

  defun(env, '/=', (args) => {
    for (let i = 0; i < args.length; i++) {
      for (let j = i + 1; j < args.length; j++) {
        if (args[i] === args[j]) return NIL;
      }
    }
    return T;
  });

  defun(env, '<', (args) => {
    for (let i = 1; i < args.length; i++) {
      if (!(args[i - 1] < args[i])) return NIL;
    }
    return T;
  });

  defun(env, '>', (args) => {
    for (let i = 1; i < args.length; i++) {
      if (!(args[i - 1] > args[i])) return NIL;
    }
    return T;
  });

  defun(env, '<=', (args) => {
    for (let i = 1; i < args.length; i++) {
      if (!(args[i - 1] <= args[i])) return NIL;
    }
    return T;
  });

  defun(env, '>=', (args) => {
    for (let i = 1; i < args.length; i++) {
      if (!(args[i - 1] >= args[i])) return NIL;
    }
    return T;
  });

  defun(env, 'zerop', (args) => toBool(args[0] === 0));
  defun(env, 'plusp', (args) => toBool(args[0] > 0));
  defun(env, 'minusp', (args) => toBool(args[0] < 0));
  defun(env, 'oddp', (args) => toBool(args[0] % 2 !== 0));
  defun(env, 'evenp', (args) => toBool(args[0] % 2 === 0));

  // === Equality ===

  defun(env, 'eq', (args) => toBool(lispEq(args[0], args[1])));
  defun(env, 'eql', (args) => toBool(lispEql(args[0], args[1])));
  defun(env, 'equal', (args) => toBool(lispEqual(args[0], args[1])));
  defun(env, 'equalp', (args) => {
    // Case-insensitive string comparison and numeric comparison
    const [a, b] = args;
    if (typeof a === 'string' && typeof b === 'string') {
      return toBool(a.toLowerCase() === b.toLowerCase());
    }
    if (typeof a === 'number' && typeof b === 'number') {
      return toBool(a === b);
    }
    return toBool(lispEqual(a, b));
  });

  defun(env, 'not', (args) => toBool(isNil(args[0])));
  defun(env, 'null', (args) => toBool(isNil(args[0])));

  // === Type Predicates ===

  defun(env, 'numberp', (args) => toBool(isNumber(args[0])));
  defun(env, 'integerp', (args) => toBool(isInteger(args[0])));
  defun(env, 'floatp', (args) => toBool(typeof args[0] === 'number' && !Number.isInteger(args[0])));
  defun(env, 'realp', (args) => toBool(isNumber(args[0])));
  defun(env, 'rationalp', (args) => toBool(isNumber(args[0])));
  defun(env, 'complexp', (args) => NIL);
  defun(env, 'stringp', (args) => toBool(typeof args[0] === 'string'));
  defun(env, 'symbolp', (args) => toBool(args[0] instanceof Symbol));
  defun(env, 'listp', (args) => toBool(args[0] === NIL || args[0] instanceof Cons));
  defun(env, 'consp', (args) => toBool(args[0] instanceof Cons));
  defun(env, 'atom', (args) => toBool(!(args[0] instanceof Cons)));
  defun(env, 'functionp', (args) => toBool(args[0] instanceof Lambda || args[0] instanceof BuiltinFunction || typeof args[0] === 'function'));
  defun(env, 'compiled-function-p', (args) => toBool(args[0] instanceof BuiltinFunction));
  defun(env, 'characterp', (args) => toBool(args[0] instanceof Char));
  defun(env, 'vectorp', (args) => toBool(Array.isArray(args[0])));
  defun(env, 'arrayp', (args) => toBool(Array.isArray(args[0])));
  defun(env, 'hash-table-p', (args) => toBool(args[0] instanceof Map));
  defun(env, 'streamp', (args) => toBool(args[0] && typeof args[0] === 'object' && '_stream' in args[0]));
  defun(env, 'keywordp', (args) => toBool(args[0] instanceof Symbol && args[0].name.startsWith(':')));
  defun(env, 'boundp', (args, env) => toBool(env.isBound(args[0])));
  defun(env, 'fboundp', (args, env) => {
    try {
      const v = env.global().lookup(args[0]);
      return toBool(v instanceof Lambda || v instanceof BuiltinFunction || typeof v === 'function');
    } catch (e) {
      return NIL;
    }
  });

  // === List Operations ===

  defun(env, 'car', (args) => car(args[0]));
  defun(env, 'cdr', (args) => cdr(args[0]));
  defun(env, 'cons', (args) => new Cons(args[0], args[1]));

  // car/cdr combinations
  const combinations = ['caar', 'cadr', 'cdar', 'cddr',
    'caaar', 'caadr', 'cadar', 'caddr', 'cdaar', 'cdadr', 'cddar', 'cdddr',
    'caaaar', 'caaadr', 'caadar', 'caaddr', 'cadaar', 'cadadr', 'caddar', 'cadddr',
    'cdaaar', 'cdaadr', 'cdadar', 'cdaddr', 'cddaar', 'cddadr', 'cdddar', 'cddddr'];

  for (const combo of combinations) {
    defun(env, combo, (args) => {
      let result = args[0];
      // Process from right to left (last letter first)
      for (let i = combo.length - 2; i >= 0; i--) {
        if (combo[i] === 'a') {
          result = car(result);
        } else {
          result = cdr(result);
        }
      }
      return result;
    });
  }

  defun(env, 'list', (args) => toList(args));
  defun(env, 'list*', (args) => {
    if (args.length === 0) return NIL;
    if (args.length === 1) return args[0];
    let result = args[args.length - 1];
    for (let i = args.length - 2; i >= 0; i--) {
      result = new Cons(args[i], result);
    }
    return result;
  });

  defun(env, 'make-list', (args) => {
    const size = args[0];
    const init = args[1] ?? NIL;
    let result = NIL;
    for (let i = 0; i < size; i++) {
      result = new Cons(init, result);
    }
    return result;
  });

  defun(env, 'append', (args) => {
    if (args.length === 0) return NIL;
    if (args.length === 1) return args[0];
    // All but last must be proper lists; last is appended as-is
    const last = args[args.length - 1];
    let result = last;
    for (let i = args.length - 2; i >= 0; i--) {
      const list = args[i];
      const elements = toArray(list);
      for (let j = elements.length - 1; j >= 0; j--) {
        result = new Cons(elements[j], result);
      }
    }
    return result;
  });

  defun(env, 'reverse', (args) => {
    const arr = toArray(args[0]);
    return toList(arr.reverse());
  });

  defun(env, 'nreverse', (args) => {
    const arr = toArray(args[0]);
    return toList(arr.reverse());
  });

  defun(env, 'length', (args) => {
    const x = args[0];
    if (x === NIL) return 0;
    if (x instanceof Cons) return listLength(x);
    if (typeof x === 'string') return x.length;
    if (Array.isArray(x)) return x.length;
    throw new LispError(`LENGTH: not a sequence: ${formatLisp(x)}`);
  });

  defun(env, 'nth', (args) => {
    const [n, list] = args;
    let current = list;
    for (let i = 0; i < n; i++) {
      if (current instanceof Cons) {
        current = current.cdr;
      } else {
        return NIL;
      }
    }
    return current instanceof Cons ? current.car : NIL;
  });

  defun(env, 'nthcdr', (args) => {
    const [n, list] = args;
    let current = list;
    for (let i = 0; i < n; i++) {
      if (current instanceof Cons) {
        current = current.cdr;
      } else {
        return NIL;
      }
    }
    return current;
  });

  defun(env, 'first', (args) => car(args[0]));
  defun(env, 'second', (args) => car(cdr(args[0])));
  defun(env, 'third', (args) => car(cdr(cdr(args[0]))));
  defun(env, 'fourth', (args) => car(cdr(cdr(cdr(args[0])))));
  defun(env, 'fifth', (args) => car(cdr(cdr(cdr(cdr(args[0]))))));
  defun(env, 'sixth', (args) => car(cdr(cdr(cdr(cdr(cdr(args[0])))))));
  defun(env, 'seventh', (args) => car(cdr(cdr(cdr(cdr(cdr(cdr(args[0]))))))));
  defun(env, 'eighth', (args) => car(cdr(cdr(cdr(cdr(cdr(cdr(cdr(args[0])))))))));
  defun(env, 'ninth', (args) => car(cdr(cdr(cdr(cdr(cdr(cdr(cdr(cdr(args[0]))))))))));
  defun(env, 'tenth', (args) => car(cdr(cdr(cdr(cdr(cdr(cdr(cdr(cdr(cdr(args[0])))))))))));

  defun(env, 'rest', (args) => cdr(args[0]));

  defun(env, 'last', (args) => {
    let list = args[0];
    if (list === NIL) return NIL;
    while (list.cdr instanceof Cons) {
      list = list.cdr;
    }
    return list;
  });

  defun(env, 'butlast', (args) => {
    const list = args[0];
    const n = args[1] ?? 1;
    const arr = toArray(list);
    return toList(arr.slice(0, Math.max(0, arr.length - n)));
  });

  defun(env, 'nbutlast', (args) => {
    const list = args[0];
    const n = args[1] ?? 1;
    const arr = toArray(list);
    return toList(arr.slice(0, Math.max(0, arr.length - n)));
  });

  defun(env, 'member', (args) => {
    const [item, list] = args;
    let current = list;
    while (current instanceof Cons) {
      if (lispEql(current.car, item)) return current;
      current = current.cdr;
    }
    return NIL;
  });

  defun(env, 'member-if', (args) => {
    const [pred, list] = args;
    let current = list;
    while (current instanceof Cons) {
      if (isTruthy(applyFunction(pred, [current.car], env))) return current;
      current = current.cdr;
    }
    return NIL;
  });

  defun(env, 'assoc', (args) => {
    const [item, alist] = args;
    let current = alist;
    while (current instanceof Cons) {
      const pair = current.car;
      if (pair instanceof Cons && lispEql(pair.car, item)) return pair;
      current = current.cdr;
    }
    return NIL;
  });

  defun(env, 'assoc-if', (args) => {
    const [pred, alist] = args;
    let current = alist;
    while (current instanceof Cons) {
      const pair = current.car;
      if (pair instanceof Cons && isTruthy(applyFunction(pred, [pair.car], env))) return pair;
      current = current.cdr;
    }
    return NIL;
  });

  defun(env, 'rassoc', (args) => {
    const [item, alist] = args;
    let current = alist;
    while (current instanceof Cons) {
      const pair = current.car;
      if (pair instanceof Cons && lispEql(pair.cdr, item)) return pair;
      current = current.cdr;
    }
    return NIL;
  });

  defun(env, 'acons', (args) => {
    const [key, value, alist] = args;
    return new Cons(new Cons(key, value), alist);
  });

  defun(env, 'pairlis', (args) => {
    const [keys, values] = args;
    const keyArr = toArray(keys);
    const valArr = toArray(values);
    let result = NIL;
    for (let i = keyArr.length - 1; i >= 0; i--) {
      result = new Cons(new Cons(keyArr[i], valArr[i] ?? NIL), result);
    }
    return result;
  });

  defun(env, 'subseq', (args) => {
    const [seq, start, end] = args;
    if (typeof seq === 'string') {
      return seq.slice(start, end);
    }
    if (Array.isArray(seq)) {
      return seq.slice(start, end);
    }
    if (seq instanceof Cons || seq === NIL) {
      const arr = toArray(seq);
      return toList(arr.slice(start, end));
    }
    throw new LispError('SUBSEQ: not a sequence');
  });

  defun(env, 'copy-list', (args) => {
    return toList(toArray(args[0]));
  });

  defun(env, 'copy-tree', (args) => {
    function copy(x) {
      if (x instanceof Cons) {
        return new Cons(copy(x.car), copy(x.cdr));
      }
      return x;
    }
    return copy(args[0]);
  });

  defun(env, 'copy-seq', (args) => {
    const seq = args[0];
    if (typeof seq === 'string') return seq;
    if (Array.isArray(seq)) return [...seq];
    return toList(toArray(seq));
  });

  defun(env, 'tree-equal', (args) => {
    function treeEq(a, b) {
      if (a instanceof Cons && b instanceof Cons) {
        return treeEq(a.car, b.car) && treeEq(a.cdr, b.cdr);
      }
      return lispEql(a, b);
    }
    return toBool(treeEq(args[0], args[1]));
  });

  defun(env, 'nconc', (args) => {
    if (args.length === 0) return NIL;
    if (args.length === 1) return args[0];

    // Find first non-nil list
    let result = NIL;
    let tail = NIL;
    for (const list of args) {
      if (list === NIL) continue;
      if (result === NIL) {
        result = list;
        tail = list;
        while (tail.cdr instanceof Cons) {
          tail = tail.cdr;
        }
      } else {
        tail.cdr = list;
        while (tail.cdr instanceof Cons) {
          tail = tail.cdr;
        }
      }
    }
    return result;
  });

  // === String Operations ===

  defun(env, 'string', (args) => {
    const x = args[0];
    if (typeof x === 'string') return x;
    if (x instanceof Symbol) return x.name;
    if (x instanceof Char) return String.fromCodePoint(x.code);
    throw new LispError(`STRING: cannot convert ${formatLisp(x)} to string`);
  });

  defun(env, 'string-upcase', (args) => args[0].toUpperCase());
  defun(env, 'string-downcase', (args) => args[0].toLowerCase());
  defun(env, 'string-capitalize', (args) => {
    return args[0].replace(/\b\w/g, c => c.toUpperCase());
  });

  defun(env, 'string=', (args) => toBool(args[0] === args[1]));
  defun(env, 'string/=', (args) => toBool(args[0] !== args[1]));
  defun(env, 'string<', (args) => toBool(args[0] < args[1]));
  defun(env, 'string>', (args) => toBool(args[0] > args[1]));
  defun(env, 'string<=', (args) => toBool(args[0] <= args[1]));
  defun(env, 'string>=', (args) => toBool(args[0] >= args[1]));
  defun(env, 'string-equal', (args) => toBool(args[0].toLowerCase() === args[1].toLowerCase()));
  defun(env, 'string-not-equal', (args) => toBool(args[0].toLowerCase() !== args[1].toLowerCase()));

  defun(env, 'string-append', (args) => args.map(String).join(''));
  defun(env, 'concatenate', (args) => {
    const resultType = args[0];
    const rest = args.slice(1);
    if (resultType instanceof Symbol && resultType.name.toLowerCase() === 'string') {
      return rest.map(s => {
        if (typeof s === 'string') return s;
        if (s instanceof Symbol) return s.name;
        if (s instanceof Char) return String.fromCodePoint(s.code);
        if (s === NIL) return '';
        return formatLisp(s, false);
      }).join('');
    }
    if (resultType instanceof Symbol && resultType.name.toLowerCase() === 'list') {
      let result = NIL;
      const allElements = [];
      for (const seq of rest) {
        allElements.push(...toArray(seq));
      }
      return toList(allElements);
    }
    if (resultType instanceof Symbol && resultType.name.toLowerCase() === 'vector') {
      const allElements = [];
      for (const seq of rest) {
        allElements.push(...toArray(seq));
      }
      return allElements;
    }
    throw new LispError(`CONCATENATE: unsupported result type: ${formatLisp(resultType)}`);
  });

  defun(env, 'string-trim', (args) => {
    const [chars, str] = args;
    const charSet = chars;
    return str.replace(new RegExp(`^[${charSet}]+|[${charSet}]+$`, 'g'), '');
  });

  defun(env, 'string-left-trim', (args) => {
    const [chars, str] = args;
    return str.replace(new RegExp(`^[${chars}]+`), '');
  });

  defun(env, 'string-right-trim', (args) => {
    const [chars, str] = args;
    return str.replace(new RegExp(`[${chars}]+$`), '');
  });

  defun(env, 'search', (args) => {
    const [seq1, seq2] = args;
    if (typeof seq1 === 'string' && typeof seq2 === 'string') {
      const idx = seq2.indexOf(seq1);
      return idx >= 0 ? idx : NIL;
    }
    return NIL;
  });

  defun(env, 'string-contains', (args) => {
    const [substr, str] = args;
    const idx = str.indexOf(substr);
    return idx >= 0 ? idx : NIL;
  });

  defun(env, 'char', (args) => {
    const [str, index] = args;
    return new Char(str.charCodeAt(index));
  });

  defun(env, 'schar', (args) => {
    const [str, index] = args;
    return new Char(str.charCodeAt(index));
  });

  defun(env, 'char-code', (args) => args[0].code);
  defun(env, 'code-char', (args) => new Char(args[0]));
  defun(env, 'char-upcase', (args) => new Char(String.fromCodePoint(args[0].code).toUpperCase().charCodeAt(0)));
  defun(env, 'char-downcase', (args) => new Char(String.fromCodePoint(args[0].code).toLowerCase().charCodeAt(0)));
  defun(env, 'char=', (args) => toBool(args[0].code === args[1].code));
  defun(env, 'char/=', (args) => toBool(args[0].code !== args[1].code));
  defun(env, 'char<', (args) => toBool(args[0].code < args[1].code));
  defun(env, 'char>', (args) => toBool(args[0].code > args[1].code));
  defun(env, 'char<=', (args) => toBool(args[0].code <= args[1].code));
  defun(env, 'char>=', (args) => toBool(args[0].code >= args[1].code));
  defun(env, 'char-equal', (args) => toBool(String.fromCodePoint(args[0].code).toLowerCase() === String.fromCodePoint(args[1].code).toLowerCase()));
  defun(env, 'alpha-char-p', (args) => toBool(/[a-zA-Z]/.test(String.fromCodePoint(args[0].code))));
  defun(env, 'digit-char-p', (args) => {
    const c = String.fromCodePoint(args[0].code);
    return /\d/.test(c) ? parseInt(c) : NIL;
  });
  defun(env, 'alphanumericp', (args) => toBool(/[a-zA-Z0-9]/.test(String.fromCodePoint(args[0].code))));
  defun(env, 'digit-char', (args) => {
    const [weight, radix] = args;
    if (weight < radix) {
      const c = weight < 10 ? 48 + weight : 55 + weight;
      return new Char(c);
    }
    return NIL;
  });

  // === Symbol Operations ===

  defun(env, 'symbol-name', (args) => args[0].name);
  defun(env, 'symbol-package', (args) => NIL);
  defun(env, 'symbol-plist', (args) => NIL);
  defun(env, 'symbol-function', (args, env) => env.global().lookup(args[0]));
  defun(env, 'symbol-value', (args, env) => env.lookup(args[0]));
  defun(env, 'make-symbol', (args) => new Symbol(args[0]));
  defun(env, 'gensym', (args) => {
    const prefix = args[0] || 'G';
    gensymCounter++;
    return new Symbol(`${prefix}${gensymCounter}`);
  });

  defun(env, 'intern', (args) => intern(args[0]));

  // === Function Operations ===

  defun(env, 'funcall', (args, env) => {
    const fn = args[0];
    const fnArgs = args.slice(1);
    return applyFunction(fn, fnArgs, env);
  });

  defun(env, 'apply', (args, env) => {
    const fn = args[0];
    const lastArg = args[args.length - 1];
    const fnArgs = [...args.slice(1, -1), ...toArray(lastArg)];
    return applyFunction(fn, fnArgs, env);
  });

  defun(env, 'mapcar', (args, env) => {
    const [fn, ...lists] = args;
    const arrays = lists.map(toArray);
    const maxLen = Math.max(...arrays.map(a => a.length));
    const result = [];
    for (let i = 0; i < maxLen; i++) {
      const callArgs = arrays.map(a => a[i] ?? NIL);
      result.push(applyFunction(fn, callArgs, env));
    }
    return toList(result);
  });

  defun(env, 'mapc', (args, env) => {
    const [fn, ...lists] = args;
    const arrays = lists.map(toArray);
    const maxLen = Math.max(...arrays.map(a => a.length));
    for (let i = 0; i < maxLen; i++) {
      const callArgs = arrays.map(a => a[i] ?? NIL);
      applyFunction(fn, callArgs, env);
    }
    return lists[0];
  });

  defun(env, 'maplist', (args, env) => {
    const [fn, ...lists] = args;
    const result = [];
    let currentLists = [...lists];
    while (currentLists.some(l => l instanceof Cons)) {
      result.push(applyFunction(fn, currentLists, env));
      currentLists = currentLists.map(cdr);
    }
    return toList(result);
  });

  defun(env, 'mapcan', (args, env) => {
    const [fn, ...lists] = args;
    const arrays = lists.map(toArray);
    const maxLen = Math.max(...arrays.map(a => a.length));
    const result = [];
    for (let i = 0; i < maxLen; i++) {
      const callArgs = arrays.map(a => a[i] ?? NIL);
      const r = applyFunction(fn, callArgs, env);
      result.push(...toArray(r));
    }
    return toList(result);
  });

  defun(env, 'mapcon', (args, env) => {
    const [fn, ...lists] = args;
    const result = [];
    let currentLists = [...lists];
    while (currentLists.some(l => l instanceof Cons)) {
      const r = applyFunction(fn, currentLists, env);
      result.push(...toArray(r));
      currentLists = currentLists.map(cdr);
    }
    return toList(result);
  });

  defun(env, 'some', (args, env) => {
    const [pred, ...lists] = args;
    const arrays = lists.map(toArray);
    const maxLen = Math.max(...arrays.map(a => a.length));
    for (let i = 0; i < maxLen; i++) {
      const callArgs = arrays.map(a => a[i] ?? NIL);
      const result = applyFunction(pred, callArgs, env);
      if (isTruthy(result)) return result;
    }
    return NIL;
  });

  defun(env, 'every', (args, env) => {
    const [pred, ...lists] = args;
    const arrays = lists.map(toArray);
    const maxLen = Math.max(...arrays.map(a => a.length));
    for (let i = 0; i < maxLen; i++) {
      const callArgs = arrays.map(a => a[i] ?? NIL);
      if (!isTruthy(applyFunction(pred, callArgs, env))) return NIL;
    }
    return T;
  });

  defun(env, 'notany', (args, env) => {
    const [pred, ...lists] = args;
    const arrays = lists.map(toArray);
    const maxLen = Math.max(...arrays.map(a => a.length));
    for (let i = 0; i < maxLen; i++) {
      const callArgs = arrays.map(a => a[i] ?? NIL);
      if (isTruthy(applyFunction(pred, callArgs, env))) return NIL;
    }
    return T;
  });

  defun(env, 'notevery', (args, env) => {
    const [pred, ...lists] = args;
    const arrays = lists.map(toArray);
    const maxLen = Math.max(...arrays.map(a => a.length));
    for (let i = 0; i < maxLen; i++) {
      const callArgs = arrays.map(a => a[i] ?? NIL);
      if (!isTruthy(applyFunction(pred, callArgs, env))) return T;
    }
    return NIL;
  });

  defun(env, 'reduce', (args, env) => {
    const [fn, seq] = args;
    const arr = toArray(seq);
    let start = 0;
    let acc;
    if (args.length >= 3 && args[2] instanceof Symbol && args[2].name === ':initial-value') {
      acc = args[3];
    } else if (arr.length === 0) {
      return applyFunction(fn, [], env);
    } else {
      acc = arr[0];
      start = 1;
    }
    for (let i = start; i < arr.length; i++) {
      acc = applyFunction(fn, [acc, arr[i]], env);
    }
    return acc;
  });

  defun(env, 'remove', (args) => {
    const [item, seq] = args;
    if (typeof seq === 'string') {
      return seq.split('').filter(c => !lispEql(new Char(c.charCodeAt(0)), item)).join('');
    }
    const arr = toArray(seq);
    const filtered = arr.filter(x => !lispEql(x, item));
    return Array.isArray(seq) ? filtered : toList(filtered);
  });

  defun(env, 'remove-if', (args, env) => {
    const [pred, seq] = args;
    const arr = toArray(seq);
    const filtered = arr.filter(x => !isTruthy(applyFunction(pred, [x], env)));
    return Array.isArray(seq) ? filtered : toList(filtered);
  });

  defun(env, 'remove-if-not', (args, env) => {
    const [pred, seq] = args;
    const arr = toArray(seq);
    const filtered = arr.filter(x => isTruthy(applyFunction(pred, [x], env)));
    return Array.isArray(seq) ? filtered : toList(filtered);
  });

  defun(env, 'remove-duplicates', (args) => {
    const seq = args[0];
    const arr = toArray(seq);
    const seen = [];
    const result = [];
    for (const item of arr) {
      if (!seen.some(s => lispEql(s, item))) {
        seen.push(item);
        result.push(item);
      }
    }
    return Array.isArray(seq) ? result : toList(result);
  });

  defun(env, 'find', (args) => {
    const [item, seq] = args;
    const arr = toArray(seq);
    return arr.find(x => lispEql(x, item)) ?? NIL;
  });

  defun(env, 'find-if', (args, env) => {
    const [pred, seq] = args;
    const arr = toArray(seq);
    return arr.find(x => isTruthy(applyFunction(pred, [x], env))) ?? NIL;
  });

  defun(env, 'find-if-not', (args, env) => {
    const [pred, seq] = args;
    const arr = toArray(seq);
    return arr.find(x => !isTruthy(applyFunction(pred, [x], env))) ?? NIL;
  });

  defun(env, 'position', (args) => {
    const [item, seq] = args;
    const arr = toArray(seq);
    const idx = arr.findIndex(x => lispEql(x, item));
    return idx >= 0 ? idx : NIL;
  });

  defun(env, 'position-if', (args, env) => {
    const [pred, seq] = args;
    const arr = toArray(seq);
    const idx = arr.findIndex(x => isTruthy(applyFunction(pred, [x], env)));
    return idx >= 0 ? idx : NIL;
  });

  defun(env, 'count', (args) => {
    const [item, seq] = args;
    const arr = toArray(seq);
    return arr.filter(x => lispEql(x, item)).length;
  });

  defun(env, 'count-if', (args, env) => {
    const [pred, seq] = args;
    const arr = toArray(seq);
    return arr.filter(x => isTruthy(applyFunction(pred, [x], env))).length;
  });

  defun(env, 'sort', (args, env) => {
    const [seq, pred] = args;
    const arr = toArray(seq);
    arr.sort((a, b) => isTruthy(applyFunction(pred, [a, b], env)) ? -1 : 1);
    return Array.isArray(seq) ? arr : toList(arr);
  });

  defun(env, 'stable-sort', (args, env) => {
    const [seq, pred] = args;
    const arr = toArray(seq);
    arr.sort((a, b) => isTruthy(applyFunction(pred, [a, b], env)) ? -1 : isTruthy(applyFunction(pred, [b, a], env)) ? 1 : 0);
    return Array.isArray(seq) ? arr : toList(arr);
  });

  // === Vector/Array Operations ===

  defun(env, 'vector', (args) => args);
  defun(env, 'make-array', (args) => {
    const dims = args[0];
    const init = args.find(a => a instanceof Symbol && a.name === ':initial-element');
    const initIdx = args.indexOf(init);
    const initVal = initIdx >= 0 ? args[initIdx + 1] : NIL;
    const size = typeof dims === 'number' ? dims : toArray(dims)[0];
    return new Array(size).fill(initVal);
  });

  defun(env, 'aref', (args) => {
    const [array, ...indices] = args;
    let result = array;
    for (const idx of indices) {
      result = result[idx];
    }
    return result;
  });

  defun(env, 'array-dimension', (args) => {
    return Array.isArray(args[0]) ? args[0].length : 0;
  });

  defun(env, 'array-dimensions', (args) => {
    return Array.isArray(args[0]) ? toList([args[0].length]) : NIL;
  });

  defun(env, 'array-total-size', (args) => {
    return Array.isArray(args[0]) ? args[0].length : 0;
  });

  defun(env, 'vector-push', (args) => {
    const [item, vector] = args;
    if (Array.isArray(vector)) {
      vector.push(item);
      return vector.length - 1;
    }
    return NIL;
  });

  defun(env, 'vector-pop', (args) => {
    const vector = args[0];
    if (Array.isArray(vector) && vector.length > 0) {
      return vector.pop();
    }
    throw new LispError('VECTOR-POP: vector is empty');
  });

  // === Hash Table Operations ===

  defun(env, 'make-hash-table', (args) => new Map());

  defun(env, 'gethash', (args) => {
    const [key, table] = args;
    if (table instanceof Map) {
      // Try to find key using eql
      for (const [k, v] of table) {
        if (lispEql(k, key)) {
          return new Values([v, T]);
        }
      }
      return new Values([NIL, NIL]);
    }
    return new Values([NIL, NIL]);
  });

  defun(env, 'remhash', (args) => {
    const [key, table] = args;
    if (table instanceof Map) {
      for (const k of table.keys()) {
        if (lispEql(k, key)) {
          table.delete(k);
          return T;
        }
      }
    }
    return NIL;
  });

  defun(env, 'maphash', (args, env) => {
    const [fn, table] = args;
    if (table instanceof Map) {
      for (const [k, v] of table) {
        applyFunction(fn, [k, v], env);
      }
    }
    return NIL;
  });

  defun(env, 'clrhash', (args) => {
    const table = args[0];
    if (table instanceof Map) {
      table.clear();
    }
    return table;
  });

  defun(env, 'hash-table-count', (args) => {
    return args[0] instanceof Map ? args[0].size : 0;
  });

  defun(env, 'hash-table-p', (args) => toBool(args[0] instanceof Map));

  // === I/O Operations ===

  defun(env, 'format', (args, env) => {
    const [dest, controlString, ...formatArgs] = args;
    let result = '';

    function processFormat(control, formatArgs) {
      let res = '';
      let argIndex = 0;
      let i = 0;

      while (i < control.length) {
        if (control[i] === '~' && i + 1 < control.length) {
          const next = control[i + 1].toUpperCase();
          switch (next) {
            case 'A':
            case 'a':
              res += formatLisp(formatArgs[argIndex++] ?? NIL, false);
              break;
            case 'S':
            case 's':
              res += formatLisp(formatArgs[argIndex++] ?? NIL, true);
              break;
            case 'D':
            case 'd':
              res += String(formatArgs[argIndex++] ?? 0);
              break;
            case 'B':
            case 'b':
              res += (formatArgs[argIndex++] ?? 0).toString(2);
              break;
            case 'O':
            case 'o':
              res += (formatArgs[argIndex++] ?? 0).toString(8);
              break;
            case 'X':
            case 'x':
              res += (formatArgs[argIndex++] ?? 0).toString(16);
              break;
            case 'C':
            case 'c': {
              const ch = formatArgs[argIndex++];
              res += ch instanceof Char ? String.fromCodePoint(ch.code) : String(ch);
              break;
            }
            case 'F':
            case 'f':
              res += (formatArgs[argIndex++] ?? 0).toString();
              break;
            case 'E':
            case 'e':
              res += (formatArgs[argIndex++] ?? 0).toExponential();
              break;
            case 'G':
            case 'g':
              res += (formatArgs[argIndex++] ?? 0).toString();
              break;
            case '%':
              res += '\n';
              break;
            case '&':
              if (res.length > 0 && !res.endsWith('\n')) {
                res += '\n';
              }
              break;
            case '~':
              res += '~';
              break;
            case 'T':
            case 't':
              res += '    '; // tab
              break;
            case '*':
              argIndex++;
              break;
            case 'R':
            case 'r': {
              const num = formatArgs[argIndex++];
              res += numberToWords(num);
              break;
            }
            case 'P':
            case 'p': {
              const n = formatArgs[argIndex - 1];
              if (n !== 1) res += 's';
              break;
            }
            case '{': {
              // Iteration - consume args from a list
              const listArg = formatArgs[argIndex++];
              const listItems = listArg === NIL ? [] : toArray(listArg);
              // Find matching ~}
              let depth = 1;
              let j = i + 2;
              const innerStart = j;
              while (j < control.length && depth > 0) {
                if (control[j] === '~' && j + 1 < control.length) {
                  if (control[j + 1] === '{') depth++;
                  else if (control[j + 1] === '}') depth--;
                  if (depth === 0) break;
                  j += 2;
                } else {
                  j++;
                }
              }
              const innerControl = control.slice(innerStart, j);
              // Iterate over list items
              let itemIdx = 0;
              while (itemIdx < listItems.length) {
                const remaining = listItems.slice(itemIdx);
                const innerRes = processFormat(innerControl, remaining);
                res += innerRes;
                // Count how many args the inner format consumed
                // Simple heuristic: count ~A, ~S, ~D etc in innerControl
                const argCount = (innerControl.match(/~[ASDCBFEGXasdbfegx]/g) || []).length;
                itemIdx += Math.max(1, argCount);
              }
              i = j + 1; // skip past ~}
              break;
            }
            case '}':
              // End of iteration - shouldn't reach here normally
              break;
            case '(': {
              // Case modification downcase
              i += 2;
              let inner = '';
              while (i < control.length && !(control[i] === '~' && i + 1 < control.length && control[i + 1] === ')')) {
                inner += control[i];
                i++;
              }
              res += inner.toLowerCase();
              i += 2; // skip ~)
              break;
            }
            default:
              // Check for numeric prefix (e.g., ~3,5F)
              if (/\d/.test(next)) {
                let numStr = '';
                while (i < control.length && /[\d,]/.test(control[i + 1])) {
                  numStr += control[i + 1];
                  i++;
                }
                i++; // skip the format char
                const formatChar = control[i]?.toUpperCase();
                if (formatChar === 'A' || formatChar === 'a') {
                  res += formatLisp(formatArgs[argIndex++] ?? NIL, false);
                } else if (formatChar === 'D' || formatChar === 'd') {
                  res += String(formatArgs[argIndex++] ?? 0);
                } else {
                  res += formatLisp(formatArgs[argIndex++] ?? NIL, false);
                }
                break;
              }
              res += '~' + control[i + 1];
              break;
          }
          i += 2;
        } else {
          res += control[i];
          i++;
        }
      }
      return res;
    }

    result = processFormat(controlString, formatArgs);

    if (dest === T || (dest instanceof Symbol && dest.name === 't')) {
      process.stdout.write(result);
      return NIL;
    }
    return result;
  });

  defun(env, 'print', (args) => {
    const output = formatLisp(args[0], true);
    process.stdout.write(`\n${output}\n`);
    return args[0];
  });

  defun(env, 'prin1', (args) => {
    process.stdout.write(formatLisp(args[0], true));
    return args[0];
  });

  defun(env, 'princ', (args) => {
    const val = args[0];
    const stream = args[1];
    const str = formatLisp(val, false);
    if (stream && typeof stream === 'object' && stream.__stringBuffer !== undefined) {
      stream.__stringBuffer += str;
    } else if (stream && typeof stream.write === 'function') {
      stream.write(str);
    } else {
      process.stdout.write(str);
    }
    return val;
  });

  defun(env, 'write-string', (args) => {
    const str = args[0];
    const stream = args[1];
    if (stream && typeof stream === 'object' && stream.__stringBuffer !== undefined) {
      stream.__stringBuffer += str;
    } else if (stream && typeof stream.write === 'function') {
      stream.write(str);
    } else {
      process.stdout.write(str);
    }
    return str;
  });

  defun(env, 'write-line', (args) => {
    const str = args[0];
    const stream = args[1];
    const out = str + '\n';
    if (stream && typeof stream === 'object' && stream.__stringBuffer !== undefined) {
      stream.__stringBuffer += out;
    } else if (stream && typeof stream.write === 'function') {
      stream.write(out);
    } else {
      process.stdout.write(out);
    }
    return str;
  });

  defun(env, 'write-char', (args) => {
    const ch = args[0];
    const stream = args[1];
    const str = String.fromCodePoint(ch.code);
    if (stream && typeof stream === 'object' && stream.__stringBuffer !== undefined) {
      stream.__stringBuffer += str;
    } else if (stream && typeof stream.write === 'function') {
      stream.write(str);
    } else {
      process.stdout.write(str);
    }
    return ch;
  });

  defun(env, 'make-string-output-stream', (args) => {
    return { __stringBuffer: '', write(s) { this.__stringBuffer += s; } };
  });

  defun(env, 'get-output-stream-string', (args) => {
    const stream = args[0];
    if (stream && typeof stream === 'object' && stream.__stringBuffer !== undefined) {
      return stream.__stringBuffer;
    }
    return '';
  });

  defun(env, 'terpri', (args) => {
    process.stdout.write('\n');
    return NIL;
  });

  defun(env, 'fresh-line', (args) => {
    // Simplified
    process.stdout.write('\n');
    return NIL;
  });

  defun(env, 'read-line', (args) => {
    // Simplified - in a real REPL this would read from stdin
    return new Values(['', NIL]);
  });

  defun(env, 'read', (args) => {
    return NIL;
  });

  defun(env, 'read-from-string', (args) => {
    const str = args[0];
    return new Values([parseOne(str), NIL]);
  });

  // === Type Conversion ===

  defun(env, 'coerce', (args) => {
    const [x, type] = args;
    if (type instanceof Symbol) {
      switch (type.name.toLowerCase()) {
        case 'list':
          if (x instanceof Cons || x === NIL) return x;
          if (Array.isArray(x)) return toList(x);
          return toList([x]);
        case 'vector':
        case 'array':
          if (Array.isArray(x)) return x;
          if (x instanceof Cons || x === NIL) return toArray(x);
          return [x];
        case 'string':
          if (typeof x === 'string') return x;
          if (x instanceof Symbol) return x.name;
          if (x instanceof Cons || x === NIL) {
            return toArray(x).map(c => c instanceof Char ? String.fromCodePoint(c.code) : String(c)).join('');
          }
          return String(x);
        case 'character':
          if (x instanceof Char) return x;
          if (typeof x === 'string' && x.length === 1) return new Char(x.charCodeAt(0));
          break;
        case 'integer':
          return Math.trunc(Number(x));
        case 'float':
          return Number(x);
        case 'number':
          return Number(x);
        case 'function':
          if (x instanceof Lambda || x instanceof BuiltinFunction) return x;
          break;
      }
    }
    throw new LispError(`COERCE: cannot coerce ${formatLisp(x)} to ${formatLisp(type)}`);
  });

  // === Type-of ===

  defun(env, 'type-of', (args) => {
    const x = args[0];
    if (x === NIL) return intern('NULL');
    if (x === T) return intern('BOOLEAN');
    if (typeof x === 'number') {
      return Number.isInteger(x) ? intern('INTEGER') : intern('FLOAT');
    }
    if (typeof x === 'string') return intern('STRING');
    if (x instanceof Symbol) return intern('SYMBOL');
    if (x instanceof Cons) return intern('CONS');
    if (x instanceof Char) return intern('CHARACTER');
    if (Array.isArray(x)) return intern('VECTOR');
    if (x instanceof Map) return intern('HASH-TABLE');
    if (x instanceof Lambda || x instanceof BuiltinFunction) return intern('FUNCTION');
    return intern('T');
  });

  defun(env, 'typep', (args) => {
    const [x, type] = args;
    if (type instanceof Symbol) {
      switch (type.name) {
        case 'number': return toBool(isNumber(x));
        case 'integer': return toBool(isInteger(x));
        case 'float': return toBool(typeof x === 'number' && !Number.isInteger(x));
        case 'real': return toBool(isNumber(x));
        case 'rational': return toBool(isNumber(x));
        case 'string': return toBool(typeof x === 'string');
        case 'symbol': return toBool(x instanceof Symbol);
        case 'list': return toBool(x === NIL || x instanceof Cons);
        case 'cons': return toBool(x instanceof Cons);
        case 'null': return toBool(x === NIL);
        case 'boolean': return toBool(x === T || x === NIL);
        case 'atom': return toBool(!(x instanceof Cons));
        case 'character': return toBool(x instanceof Char);
        case 'vector': return toBool(Array.isArray(x));
        case 'array': return toBool(Array.isArray(x));
        case 'hash-table': return toBool(x instanceof Map);
        case 'function': return toBool(x instanceof Lambda || x instanceof BuiltinFunction);
        case 't': return T;
      }
    }
    return NIL;
  });

  // === Error Handling ===

  defun(env, 'error', (args) => {
    const msg = args[0];
    const formatStr = typeof msg === 'string' ? msg : formatLisp(msg, false);
    if (args.length > 1) {
      // Format with args
      const controlStr = formatStr;
      const formatArgs = args.slice(1);
      let result = '';
      let argIndex = 0;
      let i = 0;
      while (i < controlStr.length) {
        if (controlStr[i] === '~' && i + 1 < controlStr.length) {
          const next = controlStr[i + 1].toUpperCase();
          if (next === 'A' || next === 'a') {
            result += formatLisp(formatArgs[argIndex++] ?? NIL, false);
            i += 2;
          } else if (next === 'S' || next === 's') {
            result += formatLisp(formatArgs[argIndex++] ?? NIL, true);
            i += 2;
          } else {
            result += controlStr[i];
            i++;
          }
        } else {
          result += controlStr[i];
          i++;
        }
      }
      throw new LispError(result);
    }
    throw new LispError(formatStr);
  });

  defun(env, 'cerror', (args) => {
    throw new LispError(args[1] || args[0]);
  });

  defun(env, 'warn', (args) => {
    const msg = typeof args[0] === 'string' ? args[0] : formatLisp(args[0], false);
    console.warn(`WARNING: ${msg}`);
    return NIL;
  });

  // === Identity ===

  defun(env, 'identity', (args) => args[0]);

  // === Compose ===

  defun(env, 'complement', (args, env) => {
    const fn = args[0];
    return new BuiltinFunction((callArgs, env) => {
      return isTruthy(applyFunction(fn, callArgs, env)) ? NIL : T;
    }, 'complement');
  });

  // === Constant Values ===

  env.global().define('MOST-POSITIVE-FIXNUM', Number.MAX_SAFE_INTEGER);
  env.global().define('MOST-NEGATIVE-FIXNUM', Number.MIN_SAFE_INTEGER);
  env.global().define('PI', Math.PI);
  env.global().define('LAMBDA-PARAMETERS-LIMIT', 255);
  env.global().define('CALL-ARGUMENTS-LIMIT', 255);
  env.global().define('ARRAY-DIMENSION-LIMIT', Number.MAX_SAFE_INTEGER);
  env.global().define('CHAR-CODE-LIMIT', 1114111);

  // === Loop (simplified version) ===
  // The full LOOP macro is very complex; this is a basic implementation

  // === Do loop ===
  // do is a special form, handled in evaluator

  // === Trace/Untrace ===
  defun(env, 'trace', (args) => NIL);
  defun(env, 'untrace', (args) => NIL);

  // === Documentation ===
  defun(env, 'documentation', (args) => NIL);

  // === Time ===
  defun(env, 'get-universal-time', (args) => Math.floor(Date.now() / 1000));
  defun(env, 'get-internal-real-time', (args) => Date.now());
  defun(env, 'get-internal-run-time', (args) => process.cpuUsage().user);
  defun(env, 'internal-time-units-per-second', (args) => 1000);

  // === Random ===
  defun(env, 'random', (args) => {
    const limit = args[0];
    if (isInteger(limit)) {
      return Math.floor(Math.random() * limit);
    }
    return Math.random() * limit;
  });

  defun(env, 'make-random-state', (args) => NIL);
  defun(env, 'random-state-p', (args) => T);

  // === Room ===
  defun(env, 'room', (args) => {
    const mem = process.memoryUsage();
    console.log(`RSS: ${(mem.rss / 1024 / 1024).toFixed(2)} MB`);
    console.log(`Heap Used: ${(mem.heapUsed / 1024 / 1024).toFixed(2)} MB`);
    console.log(`Heap Total: ${(mem.heapTotal / 1024 / 1024).toFixed(2)} MB`);
    return NIL;
  });

  // === Inspect ===
  defun(env, 'inspect', (args) => {
    console.log(formatLisp(args[0], true));
    return args[0];
  });

  // === Describe ===
  defun(env, 'describe', (args) => {
    const x = args[0];
    console.log(`${formatLisp(x, true)} is a ${formatLisp(typeOfValue(x))}`);
    return NIL;
  });

  // === Apropos ===
  defun(env, 'apropos', (args, env) => {
    const pattern = args[0].toLowerCase();
    for (const [name] of env.global().vars) {
      if (name.toLowerCase().includes(pattern)) {
        console.log(name);
      }
    }
    return NIL;
  });

  // === Disassemble ===
  defun(env, 'disassemble', (args) => NIL);

  // === Macroexpand ===
  defun(env, 'macroexpand', (args, env) => {
    const form = args[0];
    if (form instanceof Cons && form.car instanceof Symbol) {
      try {
        const binding = env.lookup(form.car);
        if (binding instanceof Lambda && binding.isMacro) {
          const expanded = applyMacro(binding, form.cdr, env);
          return new Values([expanded, T]);
        }
      } catch (e) {
        // Not a macro
      }
    }
    return new Values([form, NIL]);
  });

  defun(env, 'macroexpand-1', (args, env) => {
    const form = args[0];
    if (form instanceof Cons && form.car instanceof Symbol) {
      try {
        const binding = env.lookup(form.car);
        if (binding instanceof Lambda && binding.isMacro) {
          const expanded = applyMacro(binding, form.cdr, env);
          return new Values([expanded, T]);
        }
      } catch (e) {
        // Not a macro
      }
    }
    return new Values([form, NIL]);
  });
}

// Helper for type-of
function typeOfValue(x) {
  if (x === NIL) return intern('NULL');
  if (typeof x === 'number') return Number.isInteger(x) ? intern('INTEGER') : intern('FLOAT');
  if (typeof x === 'string') return intern('STRING');
  if (x instanceof Symbol) return intern('SYMBOL');
  if (x instanceof Cons) return intern('CONS');
  if (x instanceof Char) return intern('CHARACTER');
  if (Array.isArray(x)) return intern('VECTOR');
  if (x instanceof Map) return intern('HASH-TABLE');
  if (x instanceof Lambda || x instanceof BuiltinFunction) return intern('FUNCTION');
  return intern('T');
}

let gensymCounter = 0;

function numberToWords(n) {
  if (n === 0) return 'zero';
  if (n < 0) return 'minus ' + numberToWords(-n);
  const ones = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
    'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

  if (n < 20) return ones[n];
  if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? '-' + ones[n % 10] : '');
  if (n < 1000) return ones[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' + numberToWords(n % 100) : '');
  if (n < 1000000) return numberToWords(Math.floor(n / 1000)) + ' thousand' + (n % 1000 ? ' ' + numberToWords(n % 1000) : '');
  return n.toString();
}
