# js-to-lisp

A Common Lisp interpreter implemented in JavaScript, running on Node.js.

## Features

- **Complete Lisp data types**: Symbol, Cons, Lambda, BuiltinFunction, Char, Values, etc.
- **Lexer & Parser**: Tokenizes and parses Common Lisp source code into AST
- **Environment system**: Lexical scoping with proper variable binding
- **Special forms**: Full support for Common Lisp special forms
- **Standard library**: Comprehensive built-in functions
- **Macro system**: `defmacro` with macro expansion
- **REPL**: Interactive Read-Eval-Print Loop
- **CLI**: Evaluate Lisp files from the command line

## Installation

```bash
git clone <repository-url>
cd jsToLisp
```

No external dependencies required - uses only Node.js built-in modules.

## Usage

### REPL (Interactive Environment)

```bash
node src/repl.js
```

Example session:

```
Common Lisp Interpreter (JavaScript implementation)
Type (quit) or Ctrl+D to exit.

CL-USER> (+ 1 2 3)
6
CL-USER> (defun square (x) (* x x))
SQUARE
CL-USER> (square 5)
25
CL-USER> (format nil "Hello, ~A!" "World")
"Hello, World!"
CL-USER> (quit)
Bye!
```

### CLI (File Evaluation)

```bash
node src/cli.js <file.lisp>
```

Example:

```bash
echo '(defun fib (n) (if (< n 2) n (+ (fib (- n 1)) (fib (- n 2))))) (print (fib 10))' > fib.lisp
node src/cli.js fib.lisp
```

### Running Tests

```bash
node test.js
```

## Project Structure

```
jsToLisp/
├── src/
│   ├── types.js        # Lisp data types (Symbol, Cons, Lambda, etc.)
│   ├── lexer.js        # Tokenizer for Lisp source code
│   ├── parser.js       # Parser converting tokens to AST
│   ├── environment.js  # Environment system for variable scoping
│   ├── evaluator.js    # Evaluator with special forms
│   ├── stdlib.js       # Standard library functions
│   ├── index.js        # Main entry point
│   ├── repl.js         # Interactive REPL
│   └── cli.js          # Command-line interface
├── test.js             # Test suite
├── package.json        # Project configuration
└── spec.md             # Project specification
```

## Supported Features

### Special Forms

- **Basic**: `quote`, `function`, `if`, `cond`, `when`, `unless`, `and`, `or`, `not`
- **Definitions**: `defun`, `defmacro`, `defvar`, `defparameter`, `defconstant`, `defstruct`
- **Binding**: `let`, `let*`, `labels`, `flet`, `prog`, `prog*`
- **Assignment**: `setq`, `setf`, `psetq`, `psetf`, `shiftf`, `rotatef`
- **Iteration**: `dotimes`, `dolist`, `do`, `do*`, `loop`, `tagbody`, `go`
- **Macros**: `incf`, `decf`, `push`, `pop`, `when-let`, `if-let`, `typecase`, `etypecase`
- **Control flow**: `block`, `return-from`, `ignore-errors`, `handler-case`
- **Multiple values**: `multiple-value-bind`, `multiple-value-call`, `multiple-value-list`
- **I/O**: `with-output-to-string`, `with-input-from-string`

### Standard Library

- **Math**: `+`, `-`, `*`, `/`, `mod`, `rem`, `abs`, `max`, `min`, `sqrt`, `expt`, `floor`, `ceiling`, `truncate`, `round`
- **List operations**: `car`, `cdr`, `cons`, `list`, `append`, `reverse`, `length`, `nth`, `member`, `assoc`, `mapcar`, `mapcan`, `remove`, `remove-if`, `remove-duplicates`, `sort`, `subseq`
- **String operations**: `string-upcase`, `string-downcase`, `string=`, `string<`, `concatenate`, `subseq`
- **Hash tables**: `make-hash-table`, `gethash`, `remhash`, `hash-table-count`, `hash-table-p`
- **Arrays/Vectors**: `vector`, `aref`, `make-array`, `arrayp`
- **Characters**: `char-code`, `code-char`, `char-upcase`, `char-downcase`, `char=`, `char<`
- **Type predicates**: `integerp`, `stringp`, `listp`, `consp`, `null`, `numberp`, `symbolp`, `functionp`, `arrayp`, `hash-table-p`
- **Type operations**: `type-of`, `typep`, `coerce`
- **Equality**: `eq`, `eql`, `equal`, `equalp`
- **Higher-order functions**: `apply`, `funcall`, `mapcar`, `mapcan`, `reduce`, `every`, `some`, `notany`, `notevery`, `find`, `count`, `position`
- **I/O**: `format`, `print`, `princ`, `write-string`, `write-line`, `write-char`, `terpri`
- **Symbols**: `symbol-name`, `symbol-value`, `symbol-function`, `gensym`, `make-symbol`, `intern`
- **Structures**: `defstruct` with automatic constructor, accessor, and predicate generation
- **Format directives**: `~A`, `~S`, `~D`, `~B`, `~O`, `~X`, `~C`, `~F`, `~E`, `~G`, `~%`, `~&`, `~~`, `~T`, `~*`, `~R`, `~P`, `~{~}`, `~(~)`

### Macro System

```lisp
(defmacro my-when (test &body body)
  (list 'if test (cons 'progn body)))

(my-when t
  (print "Hello")
  (print "World"))
```

### Closures

```lisp
(defun counter ()
  (let ((c 0))
    (lambda () (incf c))))

(let ((c (counter)))
  (funcall c)  ; => 1
  (funcall c)  ; => 2
  (funcall c)) ; => 3
```

### Structures

```lisp
(defstruct point x y)

(let ((p (make-point :x 1 :y 2)))
  (list (point-x p) (point-y p)))  ; => (1 2)
```

### Loop Macro

```lisp
(loop for x in (list 1 2 3 4 5)
      when (> x 2)
      collect x)  ; => (3 4 5)

(loop for x from 1 to 5 sum x)  ; => 15

(loop for x from 1 to 5 collect (* x x))  ; => (1 4 9 16 25)
```

## Implementation Notes

- Symbol names are automatically uppercased per Common Lisp convention
- Supports both integer and floating-point numbers
- Proper tail call handling for recursion
- Error handling with `LispError` class
- Multiple values support via `Values` class
- Hash tables implemented using JavaScript `Map`
- Arrays/vectors implemented using JavaScript `Array`

## License

MIT
