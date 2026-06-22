// Parser - converts token stream into Lisp data structures (S-expressions)
import { Token, TokenType, tokenize } from './lexer.js';
import { Symbol, intern, S, Cons, NIL, T, Char, LispError, toList } from './types.js';

export class Parser {
  constructor(tokens) {
    this.tokens = tokens;
    this.pos = 0;
  }

  peek(offset = 0) {
    return this.tokens[this.pos + offset];
  }

  advance() {
    const token = this.tokens[this.pos];
    this.pos++;
    return token;
  }

  expect(type) {
    const token = this.advance();
    if (token.type !== type) {
      throw new LispError(`Expected ${type} but got ${token.type} (${token.value}) at line ${token.line}`);
    }
    return token;
  }

  parseAll() {
    const expressions = [];
    while (this.peek().type !== TokenType.EOF) {
      expressions.push(this.parseExpression());
    }
    return expressions;
  }

  parseExpression() {
    const token = this.advance();

    switch (token.type) {
      case TokenType.LPAREN:
        return this.parseList();

      case TokenType.RPAREN:
        throw new LispError('Unexpected )');

      case TokenType.QUOTE:
        return new Cons(S.QUOTE, new Cons(this.parseExpression(), NIL));

      case TokenType.QUASIQUOTE:
        return new Cons(intern('quasiquote'), new Cons(this.parseExpression(), NIL));

      case TokenType.UNQUOTE:
        return new Cons(intern('unquote'), new Cons(this.parseExpression(), NIL));

      case TokenType.UNQUOTE_SPLICING:
        return new Cons(intern('unquote-splicing'), new Cons(this.parseExpression(), NIL));

      case TokenType.FUNCTION_QUOTE:
        return new Cons(S.FUNCTION, new Cons(this.parseExpression(), NIL));

      case TokenType.SHARP_LPAREN:
        return this.parseVector();

      case TokenType.NUMBER:
        return token.value;

      case TokenType.STRING:
        return token.value;

      case TokenType.CHAR:
        return new Char(token.value.code);

      case TokenType.SYMBOL:
        return this.parseSymbol(token.value);

      case TokenType.DOT:
        throw new LispError('Unexpected . (dot outside list)');

      case TokenType.SHARP_COLON:
        // Uninterned symbol
        const nextToken = this.advance();
        if (nextToken.type !== TokenType.SYMBOL) {
          throw new LispError('Expected symbol after #:');
        }
        return new Symbol(nextToken.value); // Not interned

      case TokenType.SHARP_PLUS:
      case TokenType.SHARP_MINUS:
        // Read-time conditional - skip the feature expression and the form
        this.parseExpression(); // feature expression
        if (token.type === TokenType.SHARP_PLUS) {
          return this.parseExpression(); // Read the form if feature matches (simplified: always read)
        } else {
          this.parseExpression(); // Skip the form
          return this.parseExpression(); // Read next
        }

      case TokenType.EOF:
        throw new LispError('Unexpected end of input');

      default:
        throw new LispError(`Unexpected token: ${token.type} (${token.value})`);
    }
  }

  parseSymbol(name) {
    // Uppercase symbol names (Common Lisp convention)
    // But preserve keyword package prefix case
    let upperName = name;

    // Handle special symbols
    if (name.toLowerCase() === 'nil') {
      return NIL;
    }
    if (name.toLowerCase() === 't') {
      return T;
    }

    // Handle keyword symbols (starting with :)
    if (name.startsWith(':')) {
      return intern(':' + name.slice(1).toUpperCase());
    }

    // Handle package-qualified symbols
    if (name.includes('::')) {
      const [pkg, sym] = name.split('::');
      return intern(pkg.toUpperCase() + '::' + sym.toUpperCase());
    } else if (name.includes(':') && !name.startsWith(':')) {
      const [pkg, sym] = name.split(':');
      return intern(pkg.toUpperCase() + ':' + sym.toUpperCase());
    }

    return intern(name.toUpperCase());
  }

  parseList() {
    // We've consumed the opening (
    const elements = [];
    let tail = NIL;

    while (true) {
      const token = this.peek();

      if (token.type === TokenType.EOF) {
        throw new LispError('Unexpected end of input - unclosed list');
      }

      if (token.type === TokenType.RPAREN) {
        this.advance();
        break;
      }

      if (token.type === TokenType.DOT) {
        // Dotted pair: (a b . c)
        this.advance();
        tail = this.parseExpression();
        this.expect(TokenType.RPAREN);
        break;
      }

      elements.push(this.parseExpression());
    }

    // Build the list
    let result = tail;
    for (let i = elements.length - 1; i >= 0; i--) {
      result = new Cons(elements[i], result);
    }
    return result;
  }

  parseVector() {
    // We've consumed #(
    const elements = [];
    while (true) {
      const token = this.peek();

      if (token.type === TokenType.EOF) {
        throw new LispError('Unexpected end of input - unclosed vector');
      }

      if (token.type === TokenType.RPAREN) {
        this.advance();
        break;
      }

      elements.push(this.parseExpression());
    }
    return elements; // Vectors are JS arrays
  }
}

export function parse(input) {
  const tokens = tokenize(input);
  const parser = new Parser(tokens);
  return parser.parseAll();
}

export function parseString(input) {
  const tokens = tokenize(input);
  const parser = new Parser(tokens);
  return parser.parseAll();
}

export function parseOne(input) {
  const tokens = tokenize(input);
  const parser = new Parser(tokens);
  return parser.parseExpression();
}
