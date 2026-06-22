// Lexer/Tokenizer for Common Lisp
import { LispError } from './types.js';

// Token types
export const TokenType = {
  LPAREN: 'LPAREN',           // (
  RPAREN: 'RPAREN',           // )
  QUOTE: 'QUOTE',             // '
  QUASIQUOTE: 'QUASIQUOTE',   // `
  UNQUOTE: 'UNQUOTE',         // ,
  UNQUOTE_SPLICING: 'UNQUOTE_SPLICING', // ,@
  FUNCTION_QUOTE: 'FUNCTION_QUOTE', // #'
  SYMBOL: 'SYMBOL',
  NUMBER: 'NUMBER',
  STRING: 'STRING',
  CHAR: 'CHAR',               // #\a, #\Space, etc.
  DOT: 'DOT',                 // . (for dotted pairs)
  COMMENT: 'COMMENT',         // ; comment (usually skipped)
  BLOCK_COMMENT: 'BLOCK_COMMENT', // #| ... |#
  SHARP_LPAREN: 'SHARP_LPAREN', // #( vector
  SHARP_BACK: 'SHARP_BACK',   // #\ (char, handled separately)
  SHARP_COLON: 'SHARP_COLON', // #:
  SHARP_PLUS: 'SHARP_PLUS',   // #+
  SHARP_MINUS: 'SHARP_MINUS', // #-
  COLON: 'COLON',             // : (keyword package marker)
  DOUBLE_COLON: 'DOUBLE_COLON', // ::
  EOF: 'EOF',
};

export class Token {
  constructor(type, value, pos = 0, line = 1, col = 1) {
    this.type = type;
    this.value = value;
    this.pos = pos;
    this.line = line;
    this.col = col;
  }

  toString() {
    return `Token(${this.type}, ${JSON.stringify(this.value)})`;
  }
}

const CHAR_NAMES = {
  'space': 32,
  'newline': 10,
  'return': 13,
  'tab': 9,
  'page': 12,
  'rubout': 127,
  'linefeed': 10,
  'null': 0,
  'nul': 0,
  'backspace': 8,
  'escape': 27,
  'altmode': 27,
  'delete': 127,
};

const REVERSE_CHAR_NAMES = {
  32: 'Space',
  10: 'Newline',
  13: 'Return',
  9: 'Tab',
  12: 'Page',
  127: 'Rubout',
  0: 'Null',
  8: 'Backspace',
  27: 'Escape',
};

// Characters that terminate a symbol
const SYMBOL_TERMINATORS = new Set(['(', ')', "'", '`', ',', '"', ';', '|', '#', ' ', '\t', '\n', '\r', '\f', '\v']);

export class Lexer {
  constructor(input) {
    this.input = input;
    this.pos = 0;
    this.line = 1;
    this.col = 1;
    this.len = input.length;
  }

  peek(offset = 0) {
    return this.input[this.pos + offset];
  }

  advance() {
    const ch = this.input[this.pos];
    this.pos++;
    if (ch === '\n') {
      this.line++;
      this.col = 1;
    } else {
      this.col++;
    }
    return ch;
  }

  atEnd() {
    return this.pos >= this.len;
  }

  skipWhitespace() {
    while (!this.atEnd()) {
      const ch = this.peek();
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f' || ch === '\v') {
        this.advance();
      } else if (ch === ';') {
        // Line comment
        while (!this.atEnd() && this.peek() !== '\n') {
          this.advance();
        }
      } else {
        break;
      }
    }
  }

  // Read a line comment that starts with #|
  skipBlockComment() {
    let depth = 1;
    while (!this.atEnd() && depth > 0) {
      if (this.peek() === '#' && this.peek(1) === '|') {
        depth++;
        this.advance();
        this.advance();
      } else if (this.peek() === '|' && this.peek(1) === '#') {
        depth--;
        this.advance();
        this.advance();
      } else {
        this.advance();
      }
    }
  }

  readString() {
    let result = '';
    this.advance(); // skip opening "
    while (!this.atEnd()) {
      const ch = this.peek();
      if (ch === '"') {
        this.advance();
        return result;
      }
      if (ch === '\\') {
        this.advance();
        const next = this.peek();
        switch (next) {
          case 'n': result += '\n'; break;
          case 't': result += '\t'; break;
          case 'r': result += '\r'; break;
          case '\\': result += '\\'; break;
          case '"': result += '"'; break;
          case '0': result += '\0'; break;
          default: result += next;
        }
        this.advance();
      } else {
        result += ch;
        this.advance();
      }
    }
    throw new LispError('Unterminated string literal');
  }

  readCharLiteral() {
    // # has already been consumed, now skip \
    this.advance(); // skip \

    if (this.atEnd()) {
      throw new LispError('Incomplete character literal');
    }

    // Read a character name or single char
    let ch = this.peek();
    let name = '';

    // If followed by a letter, read the full name (could be "Space", "Newline", etc.)
    if (/[a-zA-Z]/.test(ch)) {
      name += ch;
      this.advance();
      while (!this.atEnd() && /[a-zA-Z0-9-]/.test(this.peek())) {
        name += this.advance();
      }
      // If name is a single char, return it
      if (name.length === 1) {
        return { code: name.charCodeAt(0), name: name };
      }
      // Look up named character
      const lower = name.toLowerCase();
      if (lower in CHAR_NAMES) {
        return { code: CHAR_NAMES[lower], name: name };
      }
      // Maybe it's a single character that happened to be a letter
      // e.g. #\a - but we already consumed it. If name is single char, return it.
      // Actually if name length is 1, we already returned above.
      // If we get here, it's an unknown character name
      throw new LispError(`Unknown character name: #\\${name}`);
    } else {
      // Single non-letter character
      this.advance();
      return { code: ch.charCodeAt(0), name: ch };
    }
  }

  readNumber(firstChar) {
    let numStr = firstChar;
    let hasDot = false;
    let hasExp = false;
    let hasSlash = false;
    let isSymbol = false;

    while (!this.atEnd()) {
      const ch = this.peek();
      if (/[0-9]/.test(ch)) {
        numStr += ch;
        this.advance();
      } else if (ch === '.' && !hasDot && !hasSlash && !hasExp) {
        // Check if next char is a digit
        if (/[0-9]/.test(this.peek(1)) || this.peek(1) === 'e' || this.peek(1) === 'E') {
          hasDot = true;
          numStr += ch;
          this.advance();
        } else {
          break;
        }
      } else if ((ch === 'e' || ch === 'E') && !hasExp && !hasSlash) {
        hasExp = true;
        numStr += ch;
        this.advance();
        if (this.peek() === '+' || this.peek() === '-') {
          numStr += this.advance();
        }
      } else if (ch === '/' && !hasSlash && !hasDot && !hasExp) {
        hasSlash = true;
        numStr += ch;
        this.advance();
      } else if (ch === '+' || ch === '-') {
        // Could be part of exponent, but we already handled that
        // Check if next char is a digit - if so, it's a new number
        // Otherwise, this is part of a symbol like 1+ or 1-
        const next = this.peek(1);
        if (/[0-9]/.test(next) || next === '.' || next === 'e' || next === 'E') {
          break;
        }
        // It's a symbol like 1+, 1-, 1+foo
        isSymbol = true;
        numStr += ch;
        this.advance();
        // Continue reading symbol characters
        while (!this.atEnd()) {
          const c = this.peek();
          if (c === '(' || c === ')' || c === '"' || c === ';' || c === ' ' || c === '\t' || c === '\n' || c === '\r') {
            break;
          }
          numStr += c;
          this.advance();
        }
        break;
      } else {
        break;
      }
    }

    if (isSymbol) {
      // Return as a special marker - the caller should handle this
      return { __symbol: true, name: numStr };
    }

    if (hasSlash) {
      // Ratio - not fully supported, convert to float
      const [num, den] = numStr.split('/');
      return parseFloat(num) / parseFloat(den);
    }

    if (hasDot || hasExp) {
      return parseFloat(numStr);
    }
    return parseInt(numStr, 10);
  }

  // Check if a string looks like a number
  looksLikeNumber(str) {
    if (str === '.' || str === '+' || str === '-') return false;
    // Integer
    if (/^[+-]?\d+$/.test(str)) return true;
    // Float
    if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(str)) return true;
    // Ratio
    if (/^[+-]?\d+\/\d+$/.test(str)) return true;
    return false;
  }

  readSymbol(firstChar) {
    let sym = firstChar;
    // Symbols can contain many characters; escape with |
    while (!this.atEnd()) {
      const ch = this.peek();
      if (SYMBOL_TERMINATORS.has(ch)) {
        break;
      }
      if (ch === '|') {
        // Escape sequence in symbol
        this.advance();
        while (!this.atEnd() && this.peek() !== '|') {
          sym += this.peek();
          this.advance();
        }
        if (!this.atEnd()) this.advance(); // skip closing |
      } else {
        sym += ch;
        this.advance();
      }
    }

    // Check if it's actually a number
    if (this.looksLikeNumber(sym)) {
      if (sym.includes('/')) {
        const [num, den] = sym.split('/');
        return parseFloat(num) / parseFloat(den);
      }
      if (sym.includes('.') || sym.includes('e') || sym.includes('E')) {
        return parseFloat(sym);
      }
      return parseInt(sym, 10);
    }

    // Package-qualified symbol
    if (sym.includes(':')) {
      // Keep as-is, parser will handle
      return sym;
    }

    return sym;
  }

  nextToken() {
    this.skipWhitespace();

    if (this.atEnd()) {
      return new Token(TokenType.EOF, null, this.pos, this.line, this.col);
    }

    const startLine = this.line;
    const startCol = this.col;
    const ch = this.peek();

    // Single-character tokens
    if (ch === '(') {
      this.advance();
      return new Token(TokenType.LPAREN, '(', this.pos - 1, startLine, startCol);
    }
    if (ch === ')') {
      this.advance();
      return new Token(TokenType.RPAREN, ')', this.pos - 1, startLine, startCol);
    }
    if (ch === "'") {
      this.advance();
      return new Token(TokenType.QUOTE, "'", this.pos - 1, startLine, startCol);
    }
    if (ch === '`') {
      this.advance();
      return new Token(TokenType.QUASIQUOTE, '`', this.pos - 1, startLine, startCol);
    }
    if (ch === ',') {
      this.advance();
      if (this.peek() === '@') {
        this.advance();
        return new Token(TokenType.UNQUOTE_SPLICING, ',@', this.pos - 2, startLine, startCol);
      }
      return new Token(TokenType.UNQUOTE, ',', this.pos - 1, startLine, startCol);
    }

    // String
    if (ch === '"') {
      const str = this.readString();
      return new Token(TokenType.STRING, str, this.pos, startLine, startCol);
    }

    // # dispatch
    if (ch === '#') {
      this.advance();
      const next = this.peek();

      if (next === '|') {
        // Block comment
        this.advance();
        this.skipBlockComment();
        return this.nextToken();
      }

      if (next === '\\') {
        const charInfo = this.readCharLiteral();
        return new Token(TokenType.CHAR, charInfo, this.pos, startLine, startCol);
      }

      if (next === "'") {
        this.advance();
        return new Token(TokenType.FUNCTION_QUOTE, "#'", this.pos, startLine, startCol);
      }

      if (next === '(') {
        this.advance();
        return new Token(TokenType.SHARP_LPAREN, '#(', this.pos, startLine, startCol);
      }

      if (next === 't' || next === 'T') {
        // Check that it's not part of a longer symbol
        this.advance();
        if (this.atEnd() || SYMBOL_TERMINATORS.has(this.peek())) {
          return new Token(TokenType.SYMBOL, 't', this.pos, startLine, startCol);
        }
        // It's part of a symbol like #t... - treat as symbol
        let sym = '#' + next + this.readSymbol('');
        return new Token(TokenType.SYMBOL, sym, this.pos, startLine, startCol);
      }

      if (next === 'a' || next === 'A') {
        // #a for arrays - simplified, treat as symbol prefix
        this.advance();
        if (this.atEnd() || SYMBOL_TERMINATORS.has(this.peek())) {
          return new Token(TokenType.SYMBOL, '#a', this.pos, startLine, startCol);
        }
      }

      // #+ #- readtime conditional
      if (next === '+') {
        this.advance();
        return new Token(TokenType.SHARP_PLUS, '#+', this.pos, startLine, startCol);
      }
      if (next === '-') {
        this.advance();
        return new Token(TokenType.SHARP_MINUS, '#-', this.pos, startLine, startCol);
      }

      // #: uninterned symbol
      if (next === ':') {
        this.advance();
        return new Token(TokenType.SHARP_COLON, '#:', this.pos, startLine, startCol);
      }

      // #< ... > - unreadable, skip for now
      if (next === '<') {
        throw new LispError('Unreadable object: #<...>');
      }

      // Numeric index like #0= or #0#
      if (/[0-9]/.test(next)) {
        let num = '';
        while (!this.atEnd() && /[0-9]/.test(this.peek())) {
          num += this.advance();
        }
        const marker = this.peek();
        if (marker === '=') {
          this.advance();
          // For now, ignore circular reference markers
          return this.nextToken();
        }
        if (marker === '#') {
          this.advance();
          // For now, ignore circular reference markers
          return this.nextToken();
        }
      }

      // Default: treat as part of symbol
      let sym = '#' + (next !== undefined ? this.readSymbol('') : '');
      return new Token(TokenType.SYMBOL, sym, this.pos, startLine, startCol);
    }

    // Number or symbol
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(this.peek(1)))) {
      const num = this.readNumber(this.advance());
      if (num && typeof num === 'object' && num.__symbol) {
        return new Token(TokenType.SYMBOL, num.name, this.pos, startLine, startCol);
      }
      return new Token(TokenType.NUMBER, num, this.pos, startLine, startCol);
    }

    if (ch === '+' || ch === '-') {
      // Could be a number like +5 or -5 or +.5
      const next = this.peek(1);
      if (/[0-9]/.test(next) || (next === '.' && /[0-9]/.test(this.peek(2)))) {
        const num = this.readNumber(this.advance());
        if (num && typeof num === 'object' && num.__symbol) {
          return new Token(TokenType.SYMBOL, num.name, this.pos, startLine, startCol);
        }
        return new Token(TokenType.NUMBER, num, this.pos, startLine, startCol);
      }
      // It's a symbol
      const sym = this.readSymbol(this.advance());
      return new Token(TokenType.SYMBOL, sym, this.pos, startLine, startCol);
    }

    if (ch === '.') {
      // Could be dot for dotted pair, or start of a number like .5, or a symbol
      const next = this.peek(1);
      if (next === undefined || SYMBOL_TERMINATORS.has(next)) {
        this.advance();
        return new Token(TokenType.DOT, '.', this.pos - 1, startLine, startCol);
      }
      if (/[0-9]/.test(next)) {
        const num = this.readNumber(this.advance());
        return new Token(TokenType.NUMBER, num, this.pos, startLine, startCol);
      }
      // Symbol starting with .
      const sym = this.readSymbol(this.advance());
      return new Token(TokenType.SYMBOL, sym, this.pos, startLine, startCol);
    }

    // Default: symbol
    const sym = this.readSymbol(this.advance());
    return new Token(TokenType.SYMBOL, sym, this.pos, startLine, startCol);
  }

  tokenize() {
    const tokens = [];
    let token;
    do {
      token = this.nextToken();
      tokens.push(token);
    } while (token.type !== TokenType.EOF);
    return tokens;
  }
}

export function tokenize(input) {
  const lexer = new Lexer(input);
  return lexer.tokenize();
}
