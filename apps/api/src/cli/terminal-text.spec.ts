import { describe, expect, it } from 'vitest';
import { terminalSafe } from './terminal-text.js';

describe('terminalSafe', () => {
  it('deja el texto normal, con tildes, emojis, saltos de línea y tabuladores', () => {
    const text = 'No puedo subir el DNI 😕\n\tPágina: «Documentos»';
    expect(terminalSafe(text)).toBe(text);
  });

  it('quita las secuencias de escape ANSI', () => {
    expect(terminalSafe('\u001b[31mrojo\u001b[0m')).toBe('rojo');
    expect(terminalSafe('a\u001b[2K\u001b[1Ab')).toBe('ab');
    expect(terminalSafe('\u001b]0;título falso\u0007texto')).toBe('texto');
    expect(terminalSafe('\u001b]8;;https://malo.example\u001b\\enlace\u001b]8;;\u001b\\')).toBe(
      'enlace',
    );
    expect(terminalSafe('a\u001bcb')).toBe('ab');
  });

  it('quita los controles C0, DEL, C1 y los de dirección del texto', () => {
    expect(terminalSafe('a\rb\u0008c\u0000d\u0007e\u007ff')).toBe('abcdef');
    expect(terminalSafe('a\u009b31mb\u0085c')).toBe('a31mbc');
    expect(terminalSafe('usuario\u202eftp.exe')).toBe('usuarioftp.exe');
    expect(terminalSafe('\u001b')).toBe('');
  });

  it('en una sola línea cambia saltos y tabuladores por espacios', () => {
    expect(terminalSafe('Mozilla\n── 01/01/26 · otro\tusuario', { singleLine: true })).toBe(
      'Mozilla ── 01/01/26 · otro usuario',
    );
  });
});
