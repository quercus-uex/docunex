import { describe, expect, it } from 'vitest';
import { documentFilename, exportJson, safeFilename, UniqueNames } from './account-export.js';

describe('exportación de la cuenta', () => {
  it('quita los campos internos de datos.json', () => {
    const json = JSON.parse(
      exportJson({
        documentos: [{ name: 'DNI', originalKey: 'u/originals/x.pdf', pdfKey: null, userId: 'u' }],
        expedientes: [{ version: 1, snapshot: { perfil: {} }, files: [{ storageKey: 'k' }] }],
      }),
    );
    expect(json).toEqual({
      documentos: [{ name: 'DNI' }],
      expedientes: [{ version: 1, files: [{}] }],
    });
  });

  it('limpia los nombres de fichero', () => {
    expect(safeFilename('Título: 1/2 "final"?')).toBe('Título_ 1_2 _final__');
    expect(safeFilename('..\\oculto')).toBe('_oculto');
    expect(safeFilename('   ')).toBe('documento');
  });

  it('usa el nombre legible y la extensión del fichero guardado', () => {
    expect(
      documentFilename({ name: 'DNI', originalFilename: 'foto.JPEG', originalKey: 'u/o/abc.jpg' }),
    ).toBe('DNI.jpg');
    expect(
      documentFilename({
        name: 'Título.pdf',
        originalFilename: 'x.pdf',
        originalKey: 'u/o/abc.pdf',
      }),
    ).toBe('Título.pdf');
  });

  it('no repite nombres dentro del ZIP', () => {
    const names = new UniqueNames();
    expect(names.take('documentos/DNI.pdf')).toBe('documentos/DNI.pdf');
    expect(names.take('documentos/dni.pdf')).toBe('documentos/dni (2).pdf');
    expect(names.take('documentos/DNI.pdf')).toBe('documentos/DNI (3).pdf');
  });
});
