// Evaluator - evaluates Lisp expressions
import {
  Symbol, intern, S, Cons, NIL, T, Char, Lambda, BuiltinFunction,
  Values, ReturnFromSignal, GoSignal, ThrowSignal, LispError, Condition,
  isNil, isTruthy, isList, isProperList, toList, toArray, listLength,
  car, cdr, cons, formatLisp, lispEq, lispEql, lispEqual
} from './types.js';
import { Environment } from './environment.js';

// Special forms map
const specialForms = new Map();

export function defineSpecialForm(name, fn) {
  specialForms.set(name, fn);
}

export function isSpecialForm(symbol) {
  if (!(symbol instanceof Symbol)) return false;
  return specialForms.has(symbol.name.toLowerCase());
}

// Main evaluation function
export function evalExpr(expr, env) {
  if (expr === NIL || expr === S.NIL) return NIL;
  if (expr === T || expr === S.T) return T;

  // Self-evaluating atoms
  if (typeof expr === 'number') return expr;
  if (typeof expr === 'string') return expr;
  if (expr instanceof Char) return expr;
  if (expr === true) return T;
  if (expr === false) return NIL;
  if (expr === null || expr === undefined) return NIL;
  if (Array.isArray(expr)) return expr; // vectors self-evaluate

  // Symbol - variable lookup
  if (expr instanceof Symbol) {
    // Check for keyword symbols (start with :)
    if (expr.name.startsWith(':')) {
      return expr; // Keywords self-evaluate
    }
    return env.lookup(expr);
  }

  // Cons - could be special form, macro, or function call
  if (expr instanceof Cons) {
    const head = expr.car;

    // Check if head is a symbol naming a special form
    if (head instanceof Symbol) {
      const sf = specialForms.get(head.name.toLowerCase());
      if (sf) {
        return sf(expr.cdr, env);
      }

      // Check for macros
      try {
        const binding = env.lookup(head);
        if (binding instanceof Lambda && binding.isMacro) {
          const expanded = applyMacro(binding, expr.cdr, env);
          return evalExpr(expanded, env);
        }
      } catch (e) {
        if (!(e instanceof LispError) || !e.message.startsWith('Unbound variable:')) {
          throw e;
        }
      }
    }

    // Regular function application
    const fn = evalExpr(head, env);
    const args = evalArgs(expr.cdr, env);
    return applyFunction(fn, args, env);
  }

  // Lambda and BuiltinFunction self-evaluate
  if (expr instanceof Lambda || expr instanceof BuiltinFunction) {
    return expr;
  }

  if (expr instanceof Values) {
    return expr.values[0] ?? NIL;
  }

  throw new LispError(`Cannot evaluate: ${formatLisp(expr)}`);
}

// Evaluate a list of arguments
function evalArgs(argList, env) {
  const args = [];
  while (argList instanceof Cons) {
    args.push(evalExpr(argList.car, env));
    argList = argList.cdr;
  }
  return args;
}

// Apply a function to arguments
export function applyFunction(fn, args, env) {
  if (fn instanceof BuiltinFunction) {
    return fn.fn(args, env);
  }

  if (fn instanceof Lambda) {
    if (fn.isMacro) {
      throw new LispError('Cannot apply macro as function');
    }
    return applyLambda(fn, args, env);
  }

  if (typeof fn === 'function') {
    return fn(args, env);
  }

  // If fn is a symbol, look up its function binding
  if (fn instanceof Symbol) {
    try {
      const binding = env.lookup(fn);
      if (binding instanceof Lambda || binding instanceof BuiltinFunction || typeof binding === 'function') {
        return applyFunction(binding, args, env);
      }
    } catch (e) {
      // Fall through to error
    }
  }

  throw new LispError(`Not a function: ${formatLisp(fn)}`);
}

// Apply a lambda function
function applyLambda(fn, args, callingEnv) {
  const localEnv = new Environment(fn.env, fn.name || 'lambda');

  bindParameters(fn.params, args, localEnv);

  // Implicit block around function body
  let result = NIL;
  try {
    for (const expr of fn.body) {
      result = evalExpr(expr, localEnv);
    }
    return result;
  } catch (signal) {
    if (signal instanceof ReturnFromSignal && signal.blockName === fn.name) {
      return signal.value;
    }
    throw signal;
  }
}

// Bind parameters to arguments based on lambda list type
function bindParameters(params, args, env) {
  // params is an object: { required: [], optional: [], rest: null, key: [], allowOtherKeys: false }
  let argIndex = 0;

  // Required parameters
  for (const param of params.required) {
    if (argIndex >= args.length) {
      throw new LispError(`Too few arguments to function`);
    }
    env.define(param, args[argIndex]);
    argIndex++;
  }

  // Optional parameters
  for (const opt of params.optional) {
    if (argIndex < args.length) {
      env.define(opt.name, args[argIndex]);
      if (opt.suppliedP) {
        env.define(opt.suppliedP, T);
      }
      argIndex++;
    } else {
      env.define(opt.name, opt.default ? evalExpr(opt.default, env) : NIL);
      if (opt.suppliedP) {
        env.define(opt.suppliedP, NIL);
      }
    }
  }

  // Rest parameter
  if (params.rest) {
    const restArgs = args.slice(argIndex);
    env.define(params.rest, toList(restArgs));
    argIndex = args.length; // consume all
  }

  // Keyword parameters
  if (params.key && params.key.length > 0) {
    // Collect keyword arguments from remaining args
    const keyArgs = args.slice(argIndex);
    const keyMap = new Map();

    for (let i = 0; i < keyArgs.length; i += 2) {
      if (i + 1 >= keyArgs.length) break;
      const key = keyArgs[i];
      const val = keyArgs[i + 1];
      if (key instanceof Symbol) {
        keyMap.set(key.name, val);
      }
    }

    for (const kp of params.key) {
      const keyName = kp.keywordName || `:${kp.name}`;
      const val = keyMap.has(keyName) ? keyMap.get(keyName) :
                 keyMap.has(`:${kp.name}`) ? keyMap.get(`:${kp.name}`) :
                 (kp.default ? evalExpr(kp.default, env) : NIL);
      env.define(kp.name, val);
      if (kp.suppliedP) {
        env.define(kp.suppliedP, keyMap.has(keyName) || keyMap.has(`:${kp.name}`) ? T : NIL);
      }
    }
  }

  // Check for too many arguments (if no rest/key params)
  if (!params.rest && !(params.key && params.key.length > 0) && argIndex < args.length) {
    throw new LispError(`Too many arguments to function`);
  }
}

// Apply a macro
export function applyMacro(macro, argForms, env) {
  const macroEnv = new Environment(macro.env, macro.name);

  // Macros receive unevaluated arguments
  const args = toArray(argForms);

  // For macros, we pass the raw forms
  bindParameters(macro.params, args, macroEnv);

  let result = NIL;
  for (const expr of macro.body) {
    result = evalExpr(expr, macroEnv);
  }
  return result;
}

// Parse a lambda list into parameter structure
export function parseLambdaList(lambdaList) {
  const params = {
    required: [],
    optional: [],
    rest: null,
    key: [],
    allowOtherKeys: false,
    aux: [],
  };

  if (lambdaList === NIL) return params;

  const items = toArray(lambdaList);
  let state = 'required';

  for (const item of items) {
    if (item === S.NIL) continue;

    if (item instanceof Symbol) {
      const name = item.name;

      if (name === '&OPTIONAL') { state = 'optional'; continue; }
      if (name === '&REST' || name === '&BODY') { state = 'rest'; continue; }
      if (name === '&KEY') { state = 'key'; continue; }
      if (name === '&ALLOW-OTHER-KEYS') { params.allowOtherKeys = true; continue; }
      if (name === '&AUX') { state = 'aux'; continue; }

      if (state === 'required') {
        params.required.push(name);
      } else if (state === 'rest') {
        params.rest = name;
        state = 'after-rest';
      } else if (state === 'after-rest') {
        // This would be a key marker after rest, unusual
        params.required.push(name);
      }
    } else if (item instanceof Cons) {
      // Complex parameter spec
      if (state === 'optional') {
        const name = item.car;
        const rest = item.cdr;
        const defaultVal = rest instanceof Cons ? rest.car : NIL;
        const suppliedP = rest instanceof Cons && rest.cdr instanceof Cons ? rest.cdr.car : null;
        params.optional.push({
          name: name instanceof Symbol ? name.name : name,
          default: defaultVal,
          suppliedP: suppliedP ? (suppliedP instanceof Symbol ? suppliedP.name : suppliedP) : null,
        });
      } else if (state === 'key') {
        const keySpec = item.car;
        const rest = item.cdr;
        let keywordName, paramName;
        if (keySpec instanceof Cons) {
          // (keyword-name var)
          keywordName = keySpec.car instanceof Symbol ? keySpec.car.name : keySpec.car;
          paramName = keySpec.cdr instanceof Symbol ? keySpec.cdr.name : keySpec.cdr;
        } else {
          paramName = keySpec instanceof Symbol ? keySpec.name : keySpec;
          keywordName = `:${paramName}`;
        }
        const defaultVal = rest instanceof Cons ? rest.car : NIL;
        const suppliedP = rest instanceof Cons && rest.cdr instanceof Cons ? rest.cdr.car : null;
        params.key.push({
          name: paramName,
          keywordName: keywordName,
          default: defaultVal,
          suppliedP: suppliedP ? (suppliedP instanceof Symbol ? suppliedP.name : suppliedP) : null,
        });
      }
    }
  }

  return params;
}

// === Special Forms ===

// quote
defineSpecialForm('quote', (args, env) => {
  return args.car;
});

// function - get the function value of a symbol
defineSpecialForm('function', (args, env) => {
  const arg = args.car;
  if (arg instanceof Symbol) {
    try {
      return env.lookup(arg);
    } catch (e) {
      throw new LispError(`Undefined function: ${arg.name}`);
    }
  }
  if (arg instanceof Cons && arg.car instanceof Symbol && arg.car.name === 'lambda') {
    return evalExpr(arg, env);
  }
  throw new LispError(`FUNCTION: not a function designator: ${formatLisp(arg)}`);
});

// lambda
defineSpecialForm('lambda', (args, env) => {
  const params = parseLambdaList(args.car);
  const body = toArray(args.cdr);
  return new Lambda(params, body, env, null, false);
});

// if
defineSpecialForm('if', (args, env) => {
  const test = evalExpr(args.car, env);
  if (isTruthy(test)) {
    return evalExpr(args.cdr.car, env);
  } else {
    if (args.cdr.cdr instanceof Cons) {
      return evalExpr(args.cdr.cdr.car, env);
    }
    return NIL;
  }
});

// when
defineSpecialForm('when', (args, env) => {
  const test = evalExpr(args.car, env);
  if (isTruthy(test)) {
    let result = NIL;
    let body = args.cdr;
    while (body instanceof Cons) {
      result = evalExpr(body.car, env);
      body = body.cdr;
    }
    return result;
  }
  return NIL;
});

// unless
defineSpecialForm('unless', (args, env) => {
  const test = evalExpr(args.car, env);
  if (!isTruthy(test)) {
    let result = NIL;
    let body = args.cdr;
    while (body instanceof Cons) {
      result = evalExpr(body.car, env);
      body = body.cdr;
    }
    return result;
  }
  return NIL;
});

// cond
defineSpecialForm('cond', (args, env) => {
  let clause = args;
  while (clause instanceof Cons) {
    const test = clause.car.car;
    const body = clause.car.cdr;

    if (test === T || (test instanceof Symbol && test.name === 'otherwise')) {
      // Otherwise clause
      let result = NIL;
      let b = body;
      while (b instanceof Cons) {
        result = evalExpr(b.car, env);
        b = b.cdr;
      }
      return result;
    }

    const testVal = evalExpr(test, env);
    if (isTruthy(testVal)) {
      if (body === NIL) return testVal;
      let result = NIL;
      let b = body;
      while (b instanceof Cons) {
        result = evalExpr(b.car, env);
        b = b.cdr;
      }
      return result;
    }
    clause = clause.cdr;
  }
  return NIL;
});

// case
defineSpecialForm('case', (args, env) => {
  const keyform = args.car;
  const clauses = args.cdr;
  const key = evalExpr(keyform, env);

  let clause = clauses;
  while (clause instanceof Cons) {
    const keys = clause.car.car;
    const body = clause.car.cdr;

    if (keys === T || (keys instanceof Symbol && (keys.name === 'otherwise' || keys.name === 't'))) {
      let result = NIL;
      let b = body;
      while (b instanceof Cons) {
        result = evalExpr(b.car, env);
        b = b.cdr;
      }
      return result;
    }

    // Check if key matches any of the keys in the list
    const keyList = keys instanceof Cons ? toArray(keys) : [keys];
    for (const k of keyList) {
      if (lispEql(k, key)) {
        let result = NIL;
        let b = body;
        while (b instanceof Cons) {
          result = evalExpr(b.car, env);
          b = b.cdr;
        }
        return result;
      }
    }
    clause = clause.cdr;
  }
  return NIL;
});

// ecase - like case but errors if no match
defineSpecialForm('ecase', (args, env) => {
  const keyform = args.car;
  const clauses = args.cdr;
  const key = evalExpr(keyform, env);

  let clause = clauses;
  while (clause instanceof Cons) {
    const keys = clause.car.car;
    const body = clause.car.cdr;

    const keyList = keys instanceof Cons ? toArray(keys) : [keys];
    for (const k of keyList) {
      if (lispEql(k, key)) {
        let result = NIL;
        let b = body;
        while (b instanceof Cons) {
          result = evalExpr(b.car, env);
          b = b.cdr;
        }
        return result;
      }
    }
    clause = clause.cdr;
  }
  throw new LispError(`ECASE: no match for ${formatLisp(key)}`);
});

// and
defineSpecialForm('and', (args, env) => {
  if (args === NIL) return T;
  let result = T;
  let a = args;
  while (a instanceof Cons) {
    result = evalExpr(a.car, env);
    if (!isTruthy(result)) return NIL;
    a = a.cdr;
  }
  return result;
});

// or
defineSpecialForm('or', (args, env) => {
  let a = args;
  while (a instanceof Cons) {
    const result = evalExpr(a.car, env);
    if (isTruthy(result)) return result;
    a = a.cdr;
  }
  return NIL;
});

// not is a function, not special form

// let
defineSpecialForm('let', (args, env) => {
  const bindings = args.car;
  const body = args.cdr;
  const localEnv = new Environment(env, 'let');

  // Evaluate all init forms in the OUTER environment
  const bindingList = bindings === NIL ? [] : toArray(bindings);
  const computedBindings = [];

  for (const binding of bindingList) {
    if (binding instanceof Symbol) {
      computedBindings.push({ name: binding.name, value: NIL });
    } else if (binding instanceof Cons) {
      const name = binding.car;
      const initForm = binding.cdr instanceof Cons ? binding.cdr.car : NIL;
      const value = evalExpr(initForm, env);
      computedBindings.push({ name: name instanceof Symbol ? name.name : name, value });
    }
  }

  // Bind all at once in the new environment
  for (const { name, value } of computedBindings) {
    localEnv.define(name, value);
  }

  // Evaluate body
  let result = NIL;
  let b = body;
  while (b instanceof Cons) {
    result = evalExpr(b.car, localEnv);
    b = b.cdr;
  }
  return result;
});

// let*
defineSpecialForm('let*', (args, env) => {
  const bindings = args.car;
  const body = args.cdr;
  const localEnv = new Environment(env, 'let*');

  const bindingList = bindings === NIL ? [] : toArray(bindings);

  for (const binding of bindingList) {
    if (binding instanceof Symbol) {
      localEnv.define(binding.name, NIL);
    } else if (binding instanceof Cons) {
      const name = binding.car;
      const initForm = binding.cdr instanceof Cons ? binding.cdr.car : NIL;
      const value = evalExpr(initForm, localEnv);
      localEnv.define(name instanceof Symbol ? name.name : name, value);
    }
  }

  let result = NIL;
  let b = body;
  while (b instanceof Cons) {
    result = evalExpr(b.car, localEnv);
    b = b.cdr;
  }
  return result;
});

// setq
defineSpecialForm('setq', (args, env) => {
  let result = NIL;
  let a = args;
  while (a instanceof Cons) {
    const sym = a.car;
    const valForm = a.cdr instanceof Cons ? a.cdr.car : NIL;
    const value = evalExpr(valForm, env);
    env.set(sym, value);
    result = value;
    a = a.cdr.cdr;
  }
  return result;
});

// labels - like flet but functions can refer to each other
defineSpecialForm('labels', (args, env) => {
  const bindings = toArray(args.car);
  const body = args.cdr;
  const localEnv = new Environment(env, 'labels');

  // First, create placeholder bindings so functions can see each other
  const lambdas = [];
  for (const binding of bindings) {
    const name = binding.car;
    const lambdaList = binding.cdr.car;
    const fnBody = toArray(binding.cdr.cdr);
    const params = parseLambdaList(lambdaList);
    const fn = new Lambda(params, fnBody, localEnv, name instanceof Symbol ? name.name : String(name), false);
    lambdas.push({ name, fn });
    localEnv.define(name, fn);
  }

  let result = NIL;
  let b = body;
  while (b instanceof Cons) {
    result = evalExpr(b.car, localEnv);
    b = b.cdr;
  }
  return result;
});

// flet - like labels but functions cannot refer to each other
defineSpecialForm('flet', (args, env) => {
  const bindings = toArray(args.car);
  const body = args.cdr;
  const localEnv = new Environment(env, 'flet');

  for (const binding of bindings) {
    const name = binding.car;
    const lambdaList = binding.cdr.car;
    const fnBody = toArray(binding.cdr.cdr);
    const params = parseLambdaList(lambdaList);
    // flet uses the outer environment, not localEnv
    const fn = new Lambda(params, fnBody, env, name instanceof Symbol ? name.name : String(name), false);
    localEnv.define(name, fn);
  }

  let result = NIL;
  let b = body;
  while (b instanceof Cons) {
    result = evalExpr(b.car, localEnv);
    b = b.cdr;
  }
  return result;
});

// setf - simplified, only handles variables
defineSpecialForm('setf', (args, env) => {
  let result = NIL;
  let a = args;
  while (a instanceof Cons) {
    const place = a.car;
    const valForm = a.cdr instanceof Cons ? a.cdr.car : NIL;
    const value = evalExpr(valForm, env);

    if (place instanceof Symbol) {
      env.set(place, value);
    } else if (place instanceof Cons) {
      // Handle (car x), (cdr x), (gethash k h), etc.
      const setter = place.car;
      if (setter instanceof Symbol) {
        const setterName = setter.name.toLowerCase();
        if (setterName === 'car') {
          const target = evalExpr(place.cdr.car, env);
          if (target instanceof Cons) {
            target.car = value;
          }
        } else if (setterName === 'cdr') {
          const target = evalExpr(place.cdr.car, env);
          if (target instanceof Cons) {
            target.cdr = value;
          }
        } else if (setterName === 'aref') {
          const arr = evalExpr(place.cdr.car, env);
          const idx = evalExpr(place.cdr.cdr.car, env);
          arr[idx] = value;
        } else if (setterName === 'gethash') {
          const table = evalExpr(place.cdr.cdr.car, env);
          const key = evalExpr(place.cdr.car, env);
          if (table instanceof Map) {
            table.set(key, value);
          }
        } else if (setterName === 'symbol-value') {
          const sym = evalExpr(place.cdr.car, env);
          env.global().set(sym, value);
        } else if (setterName === 'symbol-function') {
          const sym = evalExpr(place.cdr.car, env);
          env.global().set(sym, value);
        } else {
          throw new LispError(`SETF: unsupported place: ${formatLisp(place)}`);
        }
      }
    }
    result = value;
    a = a.cdr.cdr;
  }
  return result;
});

// defun
defineSpecialForm('defun', (args, env) => {
  const name = args.car;
  const lambdaList = args.cdr.car;
  const body = toArray(args.cdr.cdr);
  const params = parseLambdaList(lambdaList);

  const fn = new Lambda(params, body, env, name instanceof Symbol ? name.name : name, false);
  env.global().define(name, fn);
  return name;
});

// defmacro
defineSpecialForm('defmacro', (args, env) => {
  const name = args.car;
  const lambdaList = args.cdr.car;
  const body = toArray(args.cdr.cdr);
  const params = parseLambdaList(lambdaList);

  const macro = new Lambda(params, body, env, name instanceof Symbol ? name.name : name, true);
  env.global().define(name, macro);
  return name;
});

// defvar
defineSpecialForm('defvar', (args, env) => {
  const name = args.car;
  const initForm = args.cdr instanceof Cons ? args.cdr.car : NIL;
  const docString = args.cdr && args.cdr.cdr instanceof Cons && typeof args.cdr.cdr.car === 'string'
    ? args.cdr.cdr.car : null;

  const globalEnv = env.global();
  if (!globalEnv.isBound(name)) {
    const value = initForm !== NIL ? evalExpr(initForm, env) : NIL;
    globalEnv.define(name, value);
  }
  return name;
});

// defparameter
defineSpecialForm('defparameter', (args, env) => {
  const name = args.car;
  const initForm = args.cdr.car;
  const value = evalExpr(initForm, env);
  env.global().define(name, value);
  return name;
});

// defconstant
defineSpecialForm('defconstant', (args, env) => {
  const name = args.car;
  const initForm = args.cdr.car;
  const value = evalExpr(initForm, env);
  env.global().define(name, value);
  return name;
});

// progn
defineSpecialForm('progn', (args, env) => {
  let result = NIL;
  let a = args;
  while (a instanceof Cons) {
    result = evalExpr(a.car, env);
    a = a.cdr;
  }
  return result;
});

// prog1
defineSpecialForm('prog1', (args, env) => {
  const first = evalExpr(args.car, env);
  let a = args.cdr;
  while (a instanceof Cons) {
    evalExpr(a.car, env);
    a = a.cdr;
  }
  return first;
});

// prog2
defineSpecialForm('prog2', (args, env) => {
  evalExpr(args.car, env);
  const second = evalExpr(args.cdr.car, env);
  let a = args.cdr.cdr;
  while (a instanceof Cons) {
    evalExpr(a.car, env);
    a = a.cdr;
  }
  return second;
});

// dotimes
defineSpecialForm('dotimes', (args, env) => {
  const spec = args.car;
  const body = args.cdr;
  const varName = spec.car;
  const countForm = spec.cdr.car;
  const resultForm = spec.cdr.cdr instanceof Cons ? spec.cdr.cdr.car : NIL;

  const count = evalExpr(countForm, env);
  const localEnv = new Environment(env, 'dotimes');
  localEnv.define(varName, 0);

  try {
    for (let i = 0; i < count; i++) {
      localEnv.set(varName, i);
      let b = body;
      while (b instanceof Cons) {
        evalExpr(b.car, localEnv);
        b = b.cdr;
      }
    }
    return resultForm !== NIL ? evalExpr(resultForm, localEnv) : NIL;
  } catch (signal) {
    if (signal instanceof ReturnFromSignal && signal.blockName === 'dotimes') {
      return signal.value;
    }
    throw signal;
  }
});

// dolist
defineSpecialForm('dolist', (args, env) => {
  const spec = args.car;
  const body = args.cdr;
  const varName = spec.car;
  const listForm = spec.cdr.car;
  const resultForm = spec.cdr.cdr instanceof Cons ? spec.cdr.cdr.car : NIL;

  const list = evalExpr(listForm, env);
  const localEnv = new Environment(env, 'dolist');
  localEnv.define(varName, NIL);

  try {
    let current = list;
    while (current instanceof Cons) {
      localEnv.set(varName, current.car);
      let b = body;
      while (b instanceof Cons) {
        evalExpr(b.car, localEnv);
        b = b.cdr;
      }
      current = current.cdr;
    }
    return resultForm !== NIL ? evalExpr(resultForm, localEnv) : NIL;
  } catch (signal) {
    if (signal instanceof ReturnFromSignal && signal.blockName === 'dolist') {
      return signal.value;
    }
    throw signal;
  }
});

// do
defineSpecialForm('do', (args, env) => {
  const varSpecs = args.car;
  const endTestForm = args.cdr.car;
  const body = args.cdr.cdr;

  const endTest = endTestForm.car;
  const resultForms = endTestForm.cdr;

  const localEnv = new Environment(env, 'do');

  // Initialize variables
  const varList = toArray(varSpecs);
  const varInfos = varList.map(spec => {
    if (spec instanceof Symbol) {
      return { name: spec.name, init: NIL, step: null };
    }
    const name = spec.car;
    const init = spec.cdr instanceof Cons ? spec.cdr.car : NIL;
    const step = spec.cdr && spec.cdr.cdr instanceof Cons ? spec.cdr.cdr.car : null;
    return { name: name instanceof Symbol ? name.name : name, init, step };
  });

  // Initialize all variables
  for (const v of varInfos) {
    localEnv.define(v.name, evalExpr(v.init, env));
  }

  try {
    while (true) {
      // Check end test
      if (isTruthy(evalExpr(endTest, localEnv))) {
        // Evaluate result forms
        let result = NIL;
        let r = resultForms;
        while (r instanceof Cons) {
          result = evalExpr(r.car, localEnv);
          r = r.cdr;
        }
        return result;
      }

      // Evaluate body
      let b = body;
      while (b instanceof Cons) {
        evalExpr(b.car, localEnv);
        b = b.cdr;
      }

      // Step variables
      const newValues = varInfos.map(v => v.step ? evalExpr(v.step, localEnv) : localEnv.lookup(v.name));
      for (let i = 0; i < varInfos.length; i++) {
        localEnv.set(varInfos[i].name, newValues[i]);
      }
    }
  } catch (signal) {
    if (signal instanceof ReturnFromSignal && signal.blockName === 'do') {
      return signal.value;
    }
    throw signal;
  }
});

// do* (like do but sequential binding)
defineSpecialForm('do*', (args, env) => {
  const varSpecs = args.car;
  const endTestForm = args.cdr.car;
  const body = args.cdr.cdr;

  const endTest = endTestForm.car;
  const resultForms = endTestForm.cdr;

  const localEnv = new Environment(env, 'do*');

  const varList = toArray(varSpecs);
  const varInfos = varList.map(spec => {
    if (spec instanceof Symbol) {
      return { name: spec.name, init: NIL, step: null };
    }
    const name = spec.car;
    const init = spec.cdr instanceof Cons ? spec.cdr.car : NIL;
    const step = spec.cdr && spec.cdr.cdr instanceof Cons ? spec.cdr.cdr.car : null;
    return { name: name instanceof Symbol ? name.name : name, init, step };
  });

  // Initialize all variables sequentially
  for (const v of varInfos) {
    localEnv.define(v.name, evalExpr(v.init, localEnv));
  }

  try {
    while (true) {
      if (isTruthy(evalExpr(endTest, localEnv))) {
        let result = NIL;
        let r = resultForms;
        while (r instanceof Cons) {
          result = evalExpr(r.car, localEnv);
          r = r.cdr;
        }
        return result;
      }

      let b = body;
      while (b instanceof Cons) {
        evalExpr(b.car, localEnv);
        b = b.cdr;
      }

      // Step variables sequentially
      for (const v of varInfos) {
        if (v.step) {
          localEnv.set(v.name, evalExpr(v.step, localEnv));
        }
      }
    }
  } catch (signal) {
    if (signal instanceof ReturnFromSignal && signal.blockName === 'do*') {
      return signal.value;
    }
    throw signal;
  }
});

// loop (simplified - just a body loop with implicit nil return)
defineSpecialForm('loop', (args, env) => {
  const body = toArray(args);

  // Check for simple loop (no LOOP keywords)
  const hasKeywords = body.some(expr =>
    expr instanceof Symbol && ['for', 'while', 'until', 'repeat', 'collect', 'sum', 'count', 'do', 'in', 'from', 'to', 'below', 'above', 'by', 'when', 'unless', 'if', 'always', 'never', 'thereis', 'maximize', 'minimize', 'append', 'nconc', 'into', 'with', 'initially', 'finally', 'return', 'and', 'or'].includes(expr.name.toLowerCase())
  );

  if (!hasKeywords) {
    // Simple loop - repeat body forever
    try {
      while (true) {
        for (const expr of body) {
          evalExpr(expr, env);
        }
      }
    } catch (signal) {
      if (signal instanceof ReturnFromSignal) {
        return signal.value;
      }
      throw signal;
    }
  }

  // Complex loop with keywords - parse clauses first, then execute
  try {
    let result = NIL;
    let resultType = null; // 'list', 'sum', 'count', etc.
    let resultList = NIL;
    let resultListTail = null;
    let sumVal = 0;
    let countVal = 0;
    const forVars = [];
    const withVars = [];
    const bodyClauses = [];
    const finallyClauses = [];
    const initiallyClauses = [];
    let terminationTest = null; // function returning bool
    const localEnv = new Environment(env, 'loop');

    // Parse phase
    let i = 0;
    while (i < body.length) {
      const clause = body[i];

      if (clause instanceof Symbol) {
        const name = clause.name.toLowerCase();

        if (name === 'for' || name === 'as') {
          const varName = body[i + 1];
          const kind = body[i + 2];

          if (kind instanceof Symbol && kind.name.toLowerCase() === 'in') {
            const listExpr = body[i + 3];
            forVars.push({ name: varName, type: 'in', listExpr, values: null, index: 0 });
            i += 4;
          } else if (kind instanceof Symbol && kind.name.toLowerCase() === 'from') {
            const startExpr = body[i + 3];
            let endExpr = null, byExpr = null, below = false, upto = false;
            let j = i + 4;
            while (j < body.length && body[j] instanceof Symbol) {
              const kw = body[j].name.toLowerCase();
              if (kw === 'to' || kw === 'upto') {
                endExpr = body[j + 1];
                upto = true;
                j += 2;
              } else if (kw === 'below') {
                endExpr = body[j + 1];
                below = true;
                j += 2;
              } else if (kw === 'by') {
                byExpr = body[j + 1];
                j += 2;
              } else {
                break;
              }
            }
            forVars.push({
              name: varName, type: 'from',
              startExpr, endExpr, byExpr,
              below, upto,
              current: null, start: null, end: null, by: 1
            });
            i = j;
          } else if (kind instanceof Symbol && kind.name.toLowerCase() === 'below') {
            forVars.push({
              name: varName, type: 'from',
              startExpr: null, endExpr: body[i + 3], byExpr: null,
              below: true, upto: false,
              current: null, start: 0, end: null, by: 1
            });
            i += 4;
          } else {
            i++;
          }
        } else if (name === 'with') {
          const varName = body[i + 1];
          let val = NIL;
          let step = 2;
          if (body[i + 2] instanceof Symbol && body[i + 2].name.toLowerCase() === '=') {
            val = evalExpr(body[i + 3], env);
            step = 4;
          }
          withVars.push({ name: varName, value: val });
          i += step;
        } else if (name === 'initially') {
          i++;
          while (i < body.length && !(body[i] instanceof Symbol)) {
            initiallyClauses.push(body[i]);
            i++;
          }
        } else if (name === 'finally') {
          i++;
          while (i < body.length && !(body[i] instanceof Symbol)) {
            finallyClauses.push(body[i]);
            i++;
          }
        } else if (name === 'while') {
          const testExpr = body[i + 1];
          bodyClauses.push({ type: 'while', testExpr });
          i += 2;
        } else if (name === 'until') {
          const testExpr = body[i + 1];
          bodyClauses.push({ type: 'until', testExpr });
          i += 2;
        } else if (name === 'do' || name === 'doing') {
          i++;
          while (i < body.length && !(body[i] instanceof Symbol)) {
            bodyClauses.push({ type: 'do', expr: body[i] });
            i++;
          }
        } else if (name === 'collect') {
          bodyClauses.push({ type: 'collect', expr: body[i + 1] });
          if (resultType === null) { resultType = 'list'; }
          i += 2;
        } else if (name === 'sum') {
          bodyClauses.push({ type: 'sum', expr: body[i + 1] });
          if (resultType === null) { resultType = 'sum'; }
          i += 2;
        } else if (name === 'count') {
          bodyClauses.push({ type: 'count', expr: body[i + 1] });
          if (resultType === null) { resultType = 'count'; }
          i += 2;
        } else if (name === 'maximize') {
          bodyClauses.push({ type: 'maximize', expr: body[i + 1] });
          if (resultType === null) { resultType = 'maximize'; }
          i += 2;
        } else if (name === 'minimize') {
          bodyClauses.push({ type: 'minimize', expr: body[i + 1] });
          if (resultType === null) { resultType = 'minimize'; }
          i += 2;
        } else if (name === 'return') {
          bodyClauses.push({ type: 'return', expr: body[i + 1] });
          i += 2;
        } else if (name === 'when' || name === 'if') {
          const testExpr = body[i + 1];
          i += 2;
          // Collect conditional clauses
          while (i < body.length && body[i] instanceof Symbol &&
                 ['collect', 'sum', 'count', 'do', 'maximize', 'minimize', 'return'].includes(body[i].name.toLowerCase())) {
            const actName = body[i].name.toLowerCase();
            bodyClauses.push({ type: 'when', testExpr, actType: actName, expr: body[i + 1] });
            if (resultType === null && actName === 'collect') {
              resultType = 'list';
            } else if (resultType === null && (actName === 'sum' || actName === 'count')) {
              resultType = actName;
            } else if (resultType === null && (actName === 'maximize' || actName === 'minimize')) {
              resultType = actName;
            }
            i += 2;
          }
        } else if (name === 'unless') {
          const testExpr = body[i + 1];
          i += 2;
          while (i < body.length && body[i] instanceof Symbol &&
                 ['collect', 'sum', 'count', 'do', 'maximize', 'minimize', 'return'].includes(body[i].name.toLowerCase())) {
            const actName = body[i].name.toLowerCase();
            bodyClauses.push({ type: 'unless', testExpr, actType: actName, expr: body[i + 1] });
            if (resultType === null && actName === 'collect') {
              resultType = 'list';
            } else if (resultType === null && (actName === 'sum' || actName === 'count')) {
              resultType = actName;
            }
            i += 2;
          }
        } else {
          i++;
        }
      } else {
        // Bare expression
        bodyClauses.push({ type: 'do', expr: clause });
        i++;
      }
    }

    // Initialize with-vars
    for (const w of withVars) {
      localEnv.define(w.name, w.value);
    }

    // Initialize for-vars
    for (const fv of forVars) {
      if (fv.type === 'in') {
        fv.values = toArray(evalExpr(fv.listExpr, env));
        fv.index = 0;
        if (fv.values.length > 0) {
          localEnv.define(fv.name, fv.values[0]);
        }
      } else if (fv.type === 'from') {
        fv.start = fv.startExpr ? evalExpr(fv.startExpr, env) : 0;
        fv.end = fv.endExpr ? evalExpr(fv.endExpr, env) : null;
        fv.by = fv.byExpr ? evalExpr(fv.byExpr, env) : 1;
        fv.current = fv.start;
        localEnv.define(fv.name, fv.current);
      }
    }

    // Run initially
    for (const expr of initiallyClauses) {
      evalExpr(expr, localEnv);
    }

    let maxVal = -Infinity;
    let minVal = Infinity;

    // Main loop
    while (true) {
      // Check if any for-var is exhausted
      let exhausted = false;
      for (const fv of forVars) {
        if (fv.type === 'in') {
          if (fv.index >= fv.values.length) {
            exhausted = true;
            break;
          }
        } else if (fv.type === 'from') {
          if (fv.end !== null) {
            if (fv.below ? fv.current >= fv.end : fv.current > fv.end) {
              exhausted = true;
              break;
            }
          }
        }
      }
      if (exhausted) break;

      // Execute body clauses
      let shouldReturn = false;
      let returnValue = NIL;
      for (const clause of bodyClauses) {
        switch (clause.type) {
          case 'while':
            if (!isTruthy(evalExpr(clause.testExpr, localEnv))) {
              exhausted = true;
            }
            break;
          case 'until':
            if (isTruthy(evalExpr(clause.testExpr, localEnv))) {
              exhausted = true;
            }
            break;
          case 'do':
            evalExpr(clause.expr, localEnv);
            break;
          case 'collect': {
            const val = evalExpr(clause.expr, localEnv);
            const newCell = new Cons(val, NIL);
            if (resultList === NIL) {
              resultList = newCell;
              resultListTail = newCell;
            } else {
              resultListTail.cdr = newCell;
              resultListTail = newCell;
            }
            break;
          }
          case 'sum':
            sumVal += evalExpr(clause.expr, localEnv);
            break;
          case 'count':
            if (isTruthy(evalExpr(clause.expr, localEnv))) countVal++;
            break;
          case 'maximize': {
            const v = evalExpr(clause.expr, localEnv);
            if (v > maxVal) maxVal = v;
            break;
          }
          case 'minimize': {
            const v = evalExpr(clause.expr, localEnv);
            if (v < minVal) minVal = v;
            break;
          }
          case 'return':
            shouldReturn = true;
            returnValue = evalExpr(clause.expr, localEnv);
            break;
          case 'when':
            if (isTruthy(evalExpr(clause.testExpr, localEnv))) {
              const v = evalExpr(clause.expr, localEnv);
              if (clause.actType === 'collect') {
                const newCell = new Cons(v, NIL);
                if (resultList === NIL) {
                  resultList = newCell;
                  resultListTail = newCell;
                } else {
                  resultListTail.cdr = newCell;
                  resultListTail = newCell;
                }
              } else if (clause.actType === 'sum') {
                sumVal += v;
              } else if (clause.actType === 'count') {
                if (isTruthy(v)) countVal++;
              } else if (clause.actType === 'maximize') {
                if (v > maxVal) maxVal = v;
              } else if (clause.actType === 'minimize') {
                if (v < minVal) minVal = v;
              } else if (clause.actType === 'return') {
                shouldReturn = true;
                returnValue = v;
              } else if (clause.actType === 'do') {
                // already evaluated
              }
            }
            break;
          case 'unless':
            if (!isTruthy(evalExpr(clause.testExpr, localEnv))) {
              const v = evalExpr(clause.expr, localEnv);
              if (clause.actType === 'collect') {
                const newCell = new Cons(v, NIL);
                if (resultList === NIL) {
                  resultList = newCell;
                  resultListTail = newCell;
                } else {
                  resultListTail.cdr = newCell;
                  resultListTail = newCell;
                }
              } else if (clause.actType === 'sum') {
                sumVal += v;
              } else if (clause.actType === 'count') {
                if (isTruthy(v)) countVal++;
              }
            }
            break;
        }
        if (shouldReturn) break;
        if (exhausted) break;
      }

      if (shouldReturn) {
        // Run finally
        for (const expr of finallyClauses) {
          evalExpr(expr, localEnv);
        }
        return returnValue;
      }
      if (exhausted) break;

      // Advance for-vars
      for (const fv of forVars) {
        if (fv.type === 'in') {
          fv.index++;
          if (fv.index < fv.values.length) {
            localEnv.set(fv.name, fv.values[fv.index]);
          }
        } else if (fv.type === 'from') {
          fv.current += fv.by;
          localEnv.set(fv.name, fv.current);
        }
      }
    }

    // Run finally
    for (const expr of finallyClauses) {
      evalExpr(expr, localEnv);
    }

    // Determine result
    switch (resultType) {
      case 'list': return resultList;
      case 'sum': return sumVal;
      case 'count': return countVal;
      case 'maximize': return maxVal === -Infinity ? NIL : maxVal;
      case 'minimize': return minVal === Infinity ? NIL : minVal;
      default: return NIL;
    }
  } catch (signal) {
    if (signal instanceof ReturnFromSignal) {
      return signal.value;
    }
    throw signal;
  }
});

function nconc(a, b) {
  if (a === NIL) return b;
  let tail = a;
  while (tail.cdr instanceof Cons) {
    tail = tail.cdr;
  }
  tail.cdr = b;
  return a;
}

// block
defineSpecialForm('block', (args, env) => {
  const name = args.car;
  const body = args.cdr;

  try {
    let result = NIL;
    let a = body;
    while (a instanceof Cons) {
      result = evalExpr(a.car, env);
      a = a.cdr;
    }
    return result;
  } catch (signal) {
    if (signal instanceof ReturnFromSignal && signal.blockName === name.name) {
      return signal.value;
    }
    throw signal;
  }
});

// return-from
defineSpecialForm('return-from', (args, env) => {
  const name = args.car;
  const valueForm = args.cdr instanceof Cons ? args.cdr.car : NIL;
  const value = evalExpr(valueForm, env);
  throw new ReturnFromSignal(name instanceof Symbol ? name.name : name, value);
});

// return
defineSpecialForm('return', (args, env) => {
  const valueForm = args instanceof Cons ? args.car : NIL;
  const value = evalExpr(valueForm, env);
  throw new ReturnFromSignal('nil', value);
});

// tagbody
defineSpecialForm('tagbody', (args, env) => {
  const tags = new Map(); // tag name -> position in body
  const body = toArray(args);

  // Find all tags
  for (let i = 0; i < body.length; i++) {
    if (body[i] instanceof Symbol) {
      tags.set(body[i].name, i);
    }
  }

  let i = 0;
  while (i < body.length) {
    const expr = body[i];
    if (expr instanceof Symbol) {
      // It's a tag, skip
      i++;
      continue;
    }
    try {
      evalExpr(expr, env);
    } catch (signal) {
      if (signal instanceof GoSignal) {
        const tag = signal.tag;
        if (tags.has(tag instanceof Symbol ? tag.name : tag)) {
          i = tags.get(tag instanceof Symbol ? tag.name : tag);
          continue;
        }
        throw signal;
      }
      throw signal;
    }
    i++;
  }
  return NIL;
});

// go
defineSpecialForm('go', (args, env) => {
  const tag = args.car;
  throw new GoSignal(tag);
});

// catch
defineSpecialForm('catch', (args, env) => {
  const tag = evalExpr(args.car, env);
  const body = args.cdr;

  try {
    let result = NIL;
    let a = body;
    while (a instanceof Cons) {
      result = evalExpr(a.car, env);
      a = a.cdr;
    }
    return result;
  } catch (signal) {
    if (signal instanceof ThrowSignal) {
      if (lispEql(signal.tag, tag)) {
        return signal.value;
      }
    }
    throw signal;
  }
});

// throw
defineSpecialForm('throw', (args, env) => {
  const tag = evalExpr(args.car, env);
  const value = evalExpr(args.cdr.car, env);
  throw new ThrowSignal(tag, value);
});

// unwind-protect
defineSpecialForm('unwind-protect', (args, env) => {
  const protectedForm = args.car;
  const cleanupForms = args.cdr;

  try {
    return evalExpr(protectedForm, env);
  } finally {
    let a = cleanupForms;
    while (a instanceof Cons) {
      evalExpr(a.car, env);
      a = a.cdr;
    }
  }
});

// multiple-value-bind
defineSpecialForm('multiple-value-bind', (args, env) => {
  const vars = toArray(args.car);
  const valuesForm = args.cdr.car;
  const body = args.cdr.cdr;

  const result = evalExpr(valuesForm, env);
  const values = result instanceof Values ? result.values : [result];

  const localEnv = new Environment(env, 'mvb');
  for (let i = 0; i < vars.length; i++) {
    localEnv.define(vars[i], values[i] ?? NIL);
  }

  let r = NIL;
  let b = body;
  while (b instanceof Cons) {
    r = evalExpr(b.car, localEnv);
    b = b.cdr;
  }
  return r;
});

// values (as special form for proper multiple values)
defineSpecialForm('values', (args, env) => {
  const values = toArray(args).map(a => evalExpr(a, env));
  return new Values(values);
});

// values-list
defineSpecialForm('values-list', (args, env) => {
  const list = evalExpr(args.car, env);
  return new Values(toArray(list));
});

// eval
defineSpecialForm('eval', (args, env) => {
  const expr = evalExpr(args.car, env);
  return evalExpr(expr, env.global());
});

// the - type declaration, ignored at runtime
defineSpecialForm('the', (args, env) => {
  return evalExpr(args.cdr.car, env);
});

// declare - declarations are ignored
defineSpecialForm('declare', (args, env) => {
  return NIL;
});

// locally
defineSpecialForm('locally', (args, env) => {
  let result = NIL;
  let a = args;
  while (a instanceof Cons) {
    result = evalExpr(a.car, env);
    a = a.cdr;
  }
  return result;
});

// destructuring-bind
defineSpecialForm('destructuring-bind', (args, env) => {
  const lambdaList = args.car;
  const exprForm = args.cdr.car;
  const body = args.cdr.cdr;

  const value = evalExpr(exprForm, env);
  const localEnv = new Environment(env, 'destructuring-bind');

  // Simple destructuring for required params only
  const params = parseLambdaList(lambdaList);
  const values = toArray(value);

  let i = 0;
  for (const param of params.required) {
    localEnv.define(param, values[i] ?? NIL);
    i++;
  }

  if (params.rest) {
    localEnv.define(params.rest, toList(values.slice(i)));
  }

  let result = NIL;
  let b = body;
  while (b instanceof Cons) {
    result = evalExpr(b.car, localEnv);
    b = b.cdr;
  }
  return result;
});

// with-open-file - simplified
defineSpecialForm('with-open-file', (args, env) => {
  const spec = args.car;
  const body = args.cdr;

  const varName = spec.car;
  const rest = toArray(spec.cdr);

  // For now, this is a stub - file I/O would need Node.js fs
  // Just evaluate the body with var bound to nil
  const localEnv = new Environment(env, 'with-open-file');
  localEnv.define(varName, NIL);

  let result = NIL;
  let b = body;
  while (b instanceof Cons) {
    result = evalExpr(b.car, localEnv);
    b = b.cdr;
  }
  return result;
});

// quasiquote / unquote / unquote-splicing
defineSpecialForm('quasiquote', (args, env) => {
  return evalQuasiquote(args.car, env, 1);
});

defineSpecialForm('unquote', (args, env) => {
  throw new LispError('UNQUOTE outside of QUASIQUOTE');
});

defineSpecialForm('unquote-splicing', (args, env) => {
  throw new LispError('UNQUOTE-SPLICING outside of QUASIQUOTE');
});

function evalQuasiquote(form, env, depth) {
  if (form instanceof Cons) {
    const head = form.car;

    // Check for unquote
    if (head === intern('unquote')) {
      if (depth === 1) {
        return evalExpr(form.cdr.car, env);
      } else {
        return new Cons(intern('unquote'),
          new Cons(evalQuasiquote(form.cdr.car, env, depth - 1), NIL));
      }
    }

    // Check for quasiquote (nested)
    if (head === intern('quasiquote')) {
      return new Cons(intern('quasiquote'),
        new Cons(evalQuasiquote(form.cdr.car, env, depth + 1), NIL));
    }

    // Check for unquote-splicing in list
    if (head instanceof Cons && head.car === intern('unquote-splicing')) {
      if (depth === 1) {
        const spliced = evalExpr(head.cdr.car, env);
        const rest = evalQuasiquote(form.cdr, env, depth);
        // Splice the list
        const splicedArray = toArray(spliced);
        let result = rest;
        for (let i = splicedArray.length - 1; i >= 0; i--) {
          result = new Cons(splicedArray[i], result);
        }
        return result;
      } else {
        const newHead = new Cons(intern('unquote-splicing'),
          new Cons(evalQuasiquote(head.cdr.car, env, depth - 1), NIL));
        return new Cons(newHead, evalQuasiquote(form.cdr, env, depth));
      }
    }

    // Regular list - recurse
    const newCar = evalQuasiquote(form.car, env, depth);
    const newCdr = evalQuasiquote(form.cdr, env, depth);
    return new Cons(newCar, newCdr);
  }

  return form;
}

// define-symbol-macro
defineSpecialForm('define-symbol-macro', (args, env) => {
  const name = args.car;
  const expansion = args.cdr.car;
  // Simplified: just define as a variable
  env.global().define(name, evalExpr(expansion, env));
  return name;
});

// defstruct - simplified
defineSpecialForm('defstruct', (args, env) => {
  const name = args.car instanceof Symbol ? args.car.name : args.car;
  const slots = toArray(args.cdr).map(s => {
    if (s instanceof Symbol) return { name: s.name, default: NIL };
    if (s instanceof Cons) {
      const slotName = s.car instanceof Symbol ? s.car.name : s.car;
      const defaultForm = s.cdr instanceof Cons ? s.cdr.car : NIL;
      return { name: slotName, default: defaultForm };
    }
    return { name: String(s), default: NIL };
  });

  // Create a constructor function (uppercase name to match parser)
  const constructorName = `MAKE-${name.toUpperCase()}`;
  env.global().define(constructorName, new BuiltinFunction((args, env) => {
    const obj = { __type: name };
    for (const slot of slots) {
      obj[slot.name] = slot.default !== NIL ? evalExpr(slot.default, env) : NIL;
    }
    // Process keyword args
    for (let i = 0; i < args.length; i += 2) {
      if (i + 1 < args.length) {
        const key = args[i];
        const val = args[i + 1];
        const keyName = key instanceof Symbol ? key.name.slice(1) : String(key);
        obj[keyName] = val;
      }
    }
    return obj;
  }, constructorName));

  // Create accessor functions (uppercase names)
  for (const slot of slots) {
    const accessorName = `${name.toUpperCase()}-${slot.name.toUpperCase()}`;
    env.global().define(accessorName, new BuiltinFunction((args) => {
      const obj = args[0];
      return obj[slot.name];
    }, accessorName));
  }

  // Create a predicate
  const predicateName = `${name.toUpperCase()}-P`;
  env.global().define(predicateName, new BuiltinFunction((args) => {
    return args[0] && args[0].__type === name ? T : NIL;
  }, predicateName));

  return intern(name);
});

// ignore-errors
defineSpecialForm('ignore-errors', (args, env) => {
  try {
    let result = NIL;
    let a = args;
    while (a instanceof Cons) {
      result = evalExpr(a.car, env);
      a = a.cdr;
    }
    return result;
  } catch (e) {
    return NIL;
  }
});

// incf - increment a place
defineSpecialForm('incf', (args, env) => {
  const place = args.car;
  const delta = args.cdr instanceof Cons ? evalExpr(args.cdr.car, env) : 1;
  if (place instanceof Symbol) {
    const current = env.lookup(place);
    const newValue = current + delta;
    env.set(place, newValue);
    return newValue;
  }
  if (place instanceof Cons) {
    const setter = place.car;
    if (setter instanceof Symbol) {
      const setterName = setter.name.toLowerCase();
      if (setterName === 'car') {
        const target = evalExpr(place.cdr.car, env);
        const newValue = target.car + delta;
        target.car = newValue;
        return newValue;
      }
      if (setterName === 'aref') {
        const arr = evalExpr(place.cdr.car, env);
        const idx = evalExpr(place.cdr.cdr.car, env);
        const newValue = arr[idx] + delta;
        arr[idx] = newValue;
        return newValue;
      }
      if (setterName === 'gethash') {
        const table = evalExpr(place.cdr.cdr.car, env);
        const key = evalExpr(place.cdr.car, env);
        const current = table.get(key) ?? 0;
        const newValue = current + delta;
        table.set(key, newValue);
        return newValue;
      }
    }
  }
  throw new LispError(`INCF: unsupported place: ${formatLisp(place)}`);
});

// decf - decrement a place
defineSpecialForm('decf', (args, env) => {
  const place = args.car;
  const delta = args.cdr instanceof Cons ? evalExpr(args.cdr.car, env) : 1;
  if (place instanceof Symbol) {
    const current = env.lookup(place);
    const newValue = current - delta;
    env.set(place, newValue);
    return newValue;
  }
  throw new LispError(`DECF: unsupported place: ${formatLisp(place)}`);
});

// push - prepend item to list in place
defineSpecialForm('push', (args, env) => {
  const item = evalExpr(args.car, env);
  const place = args.cdr.car;
  if (place instanceof Symbol) {
    const current = env.lookup(place);
    const newList = new Cons(item, current);
    env.set(place, newList);
    return newList;
  }
  throw new LispError(`PUSH: unsupported place: ${formatLisp(place)}`);
});

// pop - remove first element from list in place
defineSpecialForm('pop', (args, env) => {
  const place = args.car;
  if (place instanceof Symbol) {
    const current = env.lookup(place);
    if (current instanceof Cons) {
      env.set(place, current.cdr);
      return current.car;
    }
    return NIL;
  }
  throw new LispError(`POP: unsupported place: ${formatLisp(place)}`);
});

// psetq - parallel setq
defineSpecialForm('psetq', (args, env) => {
  const pairs = [];
  let a = args;
  while (a instanceof Cons) {
    const sym = a.car;
    const valForm = a.cdr instanceof Cons ? a.cdr.car : NIL;
    pairs.push({ sym, val: evalExpr(valForm, env) });
    a = a.cdr.cdr;
  }
  for (const { sym, val } of pairs) {
    env.set(sym, val);
  }
  return NIL;
});

// psetf - parallel setf
defineSpecialForm('psetf', (args, env) => {
  const pairs = [];
  let a = args;
  while (a instanceof Cons) {
    const place = a.car;
    const valForm = a.cdr instanceof Cons ? a.cdr.car : NIL;
    pairs.push({ place, val: evalExpr(valForm, env) });
    a = a.cdr.cdr;
  }
  for (const { place, val } of pairs) {
    if (place instanceof Symbol) {
      env.set(place, val);
    }
  }
  return NIL;
});

// shiftf
defineSpecialForm('shiftf', (args, env) => {
  if (!(args.cdr instanceof Cons)) {
    return evalExpr(args.car, env);
  }
  const places = [];
  let a = args;
  while (a.cdr instanceof Cons) {
    places.push(a.car);
    a = a.cdr;
  }
  const newValue = evalExpr(a.car, env);
  const oldValues = places.map(p => evalExpr(p, env));
  for (let i = 0; i < places.length; i++) {
    if (places[i] instanceof Symbol) {
      env.set(places[i], i + 1 < places.length ? oldValues[i + 1] : newValue);
    }
  }
  return oldValues[0];
});

// rotatef
defineSpecialForm('rotatef', (args, env) => {
  const places = toArray(args);
  if (places.length === 0) return NIL;
  const values = places.map(p => evalExpr(p, env));
  const rotated = [...values.slice(1), values[0]];
  for (let i = 0; i < places.length; i++) {
    if (places[i] instanceof Symbol) {
      env.set(places[i], rotated[i]);
    }
  }
  return NIL;
});

// swap - non-standard but useful
defineSpecialForm('swap', (args, env) => {
  const [a, b] = toArray(args);
  const va = evalExpr(a, env);
  const vb = evalExpr(b, env);
  if (a instanceof Symbol) env.set(a, vb);
  if (b instanceof Symbol) env.set(b, va);
  return NIL;
});

// assert
defineSpecialForm('assert', (args, env) => {
  const testForm = args.car;
  const test = evalExpr(testForm, env);
  if (!isTruthy(test)) {
    const places = args.cdr.car;
    const msg = args.cdr.cdr instanceof Cons ? args.cdr.cdr.car : NIL;
    const msgArgs = args.cdr.cdr && args.cdr.cdr.cdr instanceof Cons ? toArray(args.cdr.cdr.cdr) : [];
    if (msg instanceof Symbol && msg.name === 'NIL') {
      throw new LispError('ASSERT failed');
    }
    let msgStr = typeof msg === 'string' ? msg : formatLisp(msg, false);
    throw new LispError(`ASSERT failed: ${msgStr}`);
  }
  return NIL;
});

// check-type
defineSpecialForm('check-type', (args, env) => {
  const place = args.car;
  const type = args.cdr.car;
  const value = evalExpr(place, env);
  // Simplified type checking
  if (type instanceof Symbol) {
    let ok = false;
    switch (type.name) {
      case 'NUMBER': ok = typeof value === 'number'; break;
      case 'INTEGER': ok = typeof value === 'number' && Number.isInteger(value); break;
      case 'STRING': ok = typeof value === 'string'; break;
      case 'SYMBOL': ok = value instanceof Symbol; break;
      case 'LIST': ok = value === NIL || value instanceof Cons; break;
      case 'CONS': ok = value instanceof Cons; break;
      default: ok = true;
    }
    if (!ok) {
      throw new LispError(`CHECK-TYPE: ${formatLisp(place)} is not of type ${type.name}`);
    }
  }
  return NIL;
});

// typecase
defineSpecialForm('typecase', (args, env) => {
  const keyform = args.car;
  const key = evalExpr(keyform, env);
  const clauses = args.cdr;

  let clause = clauses;
  while (clause instanceof Cons) {
    const type = clause.car.car;
    const body = clause.car.cdr;

    if (type instanceof Symbol && (type.name === 'T' || type.name === 'OTHERWISE')) {
      let result = NIL;
      let b = body;
      while (b instanceof Cons) {
        result = evalExpr(b.car, env);
        b = b.cdr;
      }
      return result;
    }

    let matches = false;
    if (type instanceof Symbol) {
      switch (type.name) {
        case 'NUMBER': matches = typeof key === 'number'; break;
        case 'INTEGER': matches = typeof key === 'number' && Number.isInteger(key); break;
        case 'FLOAT': matches = typeof key === 'number' && !Number.isInteger(key); break;
        case 'STRING': matches = typeof key === 'string'; break;
        case 'SYMBOL': matches = key instanceof Symbol; break;
        case 'LIST': matches = key === NIL || key instanceof Cons; break;
        case 'CONS': matches = key instanceof Cons; break;
        case 'NULL': matches = key === NIL; break;
        case 'CHARACTER': matches = key instanceof Char; break;
        case 'VECTOR': matches = Array.isArray(key); break;
        case 'HASH-TABLE': matches = key instanceof Map; break;
        case 'FUNCTION': matches = key instanceof Lambda || key instanceof BuiltinFunction; break;
      }
    }

    if (matches) {
      let result = NIL;
      let b = body;
      while (b instanceof Cons) {
        result = evalExpr(b.car, env);
        b = b.cdr;
      }
      return result;
    }
    clause = clause.cdr;
  }
  return NIL;
});

// etypecase - like typecase but errors if no match
defineSpecialForm('etypecase', (args, env) => {
  const keyform = args.car;
  const key = evalExpr(keyform, env);
  const clauses = args.cdr;

  let clause = clauses;
  while (clause instanceof Cons) {
    const type = clause.car.car;
    const body = clause.car.cdr;

    let matches = false;
    if (type instanceof Symbol) {
      switch (type.name) {
        case 'NUMBER': matches = typeof key === 'number'; break;
        case 'INTEGER': matches = typeof key === 'number' && Number.isInteger(key); break;
        case 'STRING': matches = typeof key === 'string'; break;
        case 'SYMBOL': matches = key instanceof Symbol; break;
        case 'LIST': matches = key === NIL || key instanceof Cons; break;
        case 'CONS': matches = key instanceof Cons; break;
        case 'NULL': matches = key === NIL; break;
        case 'CHARACTER': matches = key instanceof Char; break;
        case 'VECTOR': matches = Array.isArray(key); break;
      }
    }

    if (matches) {
      let result = NIL;
      let b = body;
      while (b instanceof Cons) {
        result = evalExpr(b.car, env);
        b = b.cdr;
      }
      return result;
    }
    clause = clause.cdr;
  }
  throw new LispError(`ETYPECASE: no match for ${formatLisp(key)}`);
});

// with-slots - simplified for defstruct objects
defineSpecialForm('with-slots', (args, env) => {
  const slots = toArray(args.car);
  const objForm = args.cdr.car;
  const body = args.cdr.cdr;
  const obj = evalExpr(objForm, env);

  const localEnv = new Environment(env, 'with-slots');
  for (const slot of slots) {
    const slotName = slot instanceof Symbol ? slot.name : slot;
    localEnv.define(slotName, obj[slotName]);
  }

  let result = NIL;
  let b = body;
  while (b instanceof Cons) {
    result = evalExpr(b.car, localEnv);
    b = b.cdr;
  }
  return result;
});

// prog
defineSpecialForm('prog', (args, env) => {
  const varSpecs = args.car;
  const body = args.cdr;
  const localEnv = new Environment(env, 'prog');

  // Initialize variables
  const varList = toArray(varSpecs);
  for (const spec of varList) {
    if (spec instanceof Symbol) {
      localEnv.define(spec.name, NIL);
    } else if (spec instanceof Cons) {
      const name = spec.car;
      const init = spec.cdr instanceof Cons ? spec.cdr.car : NIL;
      localEnv.define(name instanceof Symbol ? name.name : name, evalExpr(init, localEnv));
    }
  }

  try {
    // Find tags and execute body
    const bodyArr = toArray(body);
    let i = 0;
    while (i < bodyArr.length) {
      if (bodyArr[i] instanceof Symbol) {
        i++;
        continue;
      }
      evalExpr(bodyArr[i], localEnv);
      i++;
    }
    return NIL;
  } catch (signal) {
    if (signal instanceof ReturnFromSignal && signal.blockName === 'prog') {
      return signal.value;
    }
    if (signal instanceof GoSignal) {
      // Find the tag
      const tag = signal.tag;
      const tagName = tag instanceof Symbol ? tag.name : tag;
      const idx = bodyArr.findIndex(x => x instanceof Symbol && x.name === tagName);
      if (idx >= 0) {
        // Continue from there - simplified, just return nil
        return NIL;
      }
    }
    throw signal;
  }
});

// prog*
defineSpecialForm('prog*', (args, env) => {
  const varSpecs = args.car;
  const body = args.cdr;
  const localEnv = new Environment(env, 'prog*');

  const varList = toArray(varSpecs);
  for (const spec of varList) {
    if (spec instanceof Symbol) {
      localEnv.define(spec.name, NIL);
    } else if (spec instanceof Cons) {
      const name = spec.car;
      const init = spec.cdr instanceof Cons ? spec.cdr.car : NIL;
      localEnv.define(name instanceof Symbol ? name.name : name, evalExpr(init, localEnv));
    }
  }

  try {
    let b = body;
    while (b instanceof Cons) {
      if (!(b.car instanceof Symbol)) {
        evalExpr(b.car, localEnv);
      }
      b = b.cdr;
    }
    return NIL;
  } catch (signal) {
    if (signal instanceof ReturnFromSignal && signal.blockName === 'prog*') {
      return signal.value;
    }
    throw signal;
  }
});

// when-let
defineSpecialForm('when-let', (args, env) => {
  const bindingSpec = args.car;
  const body = args.cdr;
  const localEnv = new Environment(env, 'when-let');

  // Support both (var val) and ((var val) ...) forms
  if (bindingSpec instanceof Cons && bindingSpec.car instanceof Cons) {
    // List of bindings
    const bindings = toArray(bindingSpec);
    for (const binding of bindings) {
      const varName = binding.car;
      const valForm = binding.cdr.car;
      const val = evalExpr(valForm, localEnv);
      if (!isTruthy(val)) return NIL;
      localEnv.define(varName, val);
    }
  } else {
    // Single binding
    const varName = bindingSpec.car;
    const valForm = bindingSpec.cdr.car;
    const val = evalExpr(valForm, env);
    if (!isTruthy(val)) return NIL;
    localEnv.define(varName, val);
  }

  let result = NIL;
  let b = body;
  while (b instanceof Cons) {
    result = evalExpr(b.car, localEnv);
    b = b.cdr;
  }
  return result;
});

// when-let*
defineSpecialForm('when-let*', (args, env) => {
  const bindings = toArray(args.car);
  const body = args.cdr;
  const localEnv = new Environment(env, 'when-let*');

  for (const binding of bindings) {
    const varName = binding.car;
    const valForm = binding.cdr.car;
    const val = evalExpr(valForm, localEnv);
    if (!isTruthy(val)) return NIL;
    localEnv.define(varName, val);
  }

  let result = NIL;
  let b = body;
  while (b instanceof Cons) {
    result = evalExpr(b.car, localEnv);
    b = b.cdr;
  }
  return result;
});

// if-let
defineSpecialForm('if-let', (args, env) => {
  const bindingSpec = args.car;
  const thenForm = args.cdr.car;
  const elseForm = args.cdr.cdr instanceof Cons ? args.cdr.cdr.car : NIL;

  // Support both (var val) and ((var val)) forms
  let varName, val;
  if (bindingSpec instanceof Cons && bindingSpec.car instanceof Cons) {
    const binding = bindingSpec.car;
    varName = binding.car;
    val = evalExpr(binding.cdr.car, env);
  } else {
    varName = bindingSpec.car;
    val = evalExpr(bindingSpec.cdr.car, env);
  }

  if (isTruthy(val)) {
    const localEnv = new Environment(env, 'if-let');
    localEnv.define(varName, val);
    return evalExpr(thenForm, localEnv);
  }
  return evalExpr(elseForm, env);
});

// lambda-block wrapper - defun already creates implicit block via applyLambda

// with-output-to-string
defineSpecialForm('with-output-to-string', (args, env) => {
  const varName = args.car.car;
  const body = args.cdr;
  const stream = { __stringBuffer: '', write(s) { this.__stringBuffer += s; } };
  const localEnv = new Environment(env, 'with-output-to-string');
  localEnv.define(varName, stream);
  let result = NIL;
  let b = body;
  while (b instanceof Cons) {
    result = evalExpr(b.car, localEnv);
    b = b.cdr;
  }
  return stream.__stringBuffer;
});

// with-input-from-string
defineSpecialForm('with-input-from-string', (args, env) => {
  const varName = args.car.car;
  const stringForm = args.car.cdr.car;
  const body = args.cdr;
  const str = evalExpr(stringForm, env);
  let pos = 0;
  const stream = {
    __string: str,
    readChar() { return pos < this.__string.length ? this.__string[pos++] : NIL; },
    peekChar() { return pos < this.__string.length ? this.__string[pos] : NIL; },
    unreadChar() { if (pos > 0) pos--; }
  };
  const localEnv = new Environment(env, 'with-input-from-string');
  localEnv.define(varName, stream);
  let result = NIL;
  let b = body;
  while (b instanceof Cons) {
    result = evalExpr(b.car, localEnv);
    b = b.cdr;
  }
  return result;
});

// handler-case
defineSpecialForm('handler-case', (args, env) => {
  const expr = args.car;
  const clauses = args.cdr;

  try {
    return evalExpr(expr, env);
  } catch (e) {
    let clause = clauses;
    while (clause instanceof Cons) {
      const clauseSpec = clause.car;
      const conditionType = clauseSpec.car;
      const body = clauseSpec.cdr;

      if (conditionType instanceof Symbol &&
          (conditionType.name === 'error' || conditionType.name === 't' || conditionType.name === 'condition')) {
        let result = NIL;
        let b = body;
        while (b instanceof Cons) {
          result = evalExpr(b.car, env);
          b = b.cdr;
        }
        return result;
      }
      clause = clause.cdr;
    }
    throw e;
  }
});

// Export evalExpr for use in stdlib
export { evalExpr as eval };
