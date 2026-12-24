import { describe, expect, it } from 'vitest';
import {
  analyzeDocument,
  contentFingerprint,
  defaultDocumentName,
  type DocumentAnalysis,
  documentSuggestion,
  newerVersions,
  type VersionedDocument,
} from './document-analysis.js';

const TODAY = '2026-10-24';

// Textos reales extraídos con MuPDF, con los nombres y números cambiados.
const VIDA_LABORAL =
  'REFERENCIAS ELECTRÓNICAS Id. CEA: Fecha: Código CEA: Página: 19ABTG5A88WQ 29/09/2026 VINP6-OCSDC-3T34Z-VQW77-NFEAM-4OEYZ 1 Puede comprobar su autenticidad mediante el Código Electrónico de Autenticidad en la Sede Electrónica de la Seguridad Social, a través del Servicio de Verificación de Integridad de Documentos. TVLCEAIM INFORME DE VIDA LABORAL De los antecedentes obrantes en la Tesorería General de la Seguridad Social al día 29 de septiembre de 2026 , resulta que D./Dña. LUCÍA FERNÁNDEZ GÓMEZ, nacido/a el 9 de octubre de 2004, con Número de la Seguridad Social 28/12345678/40, Documento Nacional de Identidad 12345678Z, ha figurado en situación de alta en el Sistema de la Seguridad Social durante un total de 152 días.';

const AFILIACION =
  'RESOLUCIÓN: ASIGNACIÓN DE NÚMERO DE SEGURIDAD SOCIAL O NÚMERO DE AFILIACIÓN La Tesorería General de la Seguridad Social ha procedido a asignar a D./Dña. LUCÍA FERNÁNDEZ GÓMEZ Cuyos datos identificativos constan a continuación: Tipo y Número del Documento de Identidad: D.N.I. 12345678Z Fecha de nacimiento: 09/10/2004 Nacionalidad: ESPAÑA El número de Seguridad Social o de afiliación siguiente: 281234567840 Esta resolución se dicta en virtud de lo dispuesto en el Real Decreto 84/1996.';

const CITA_MEDICA =
  'Outlook Petición Cita Reconocimiento Inicial. Cáceres: 10/21/2026 10:15:00 AM Desde Secretaría Servicio Prevención <prevencion@example.org> Fecha Mié 21/10/2026 12:15 Para Lucía Fernández <lucia@example.com> Le informamos que ha solicitado cita al Servicio de Prevención para la realización del Reconocimiento inicial. Le recordamos que debe acudir en ayunas. Este mail sirve de justificante para el Servicio de Recursos Humanos en sustitución del Certificado de Aptitud hasta que se realice el reconocimiento.';

const EXPEDIENTE =
  'UNIVERSIDAD DE EXTREMADURA EXPEDIENTE ACADÉMICO COMPLETO DATOS DEL ESTUDIANTE: Nombre: LUCÍA FERNÁNDEZ GÓMEZ DNI: 12345678Z Plan de estudios: 1632 GRADO EN INGENIERÍA INFORMÁTICA Centro: Escuela Politécnica La alumna ha cursado con las siguientes calificaciones las asignaturas que se relacionan: Curso Asignatura Créditos Calificación 2022-23 Cálculo 6 Notable 7,5';

const TITULO_EN_TRAMITE =
  'CERTIFICO: D. LUCÍA FERNÁNDEZ GÓMEZ con D.N.I. 12345678Z ha superado los créditos correspondientes a la titulación GRADO EN INGENIERÍA INFORMÁTICA EN INGENIERÍA DEL SOFTWARE con fecha 27/07/26 con una nota media de 8,12 y ha solicitado la expedición de su Título Universitario Oficial correspondiente, cuya gestión está en trámite. Y para que conste a los efectos oportunos, firmo el presente certificado en CÁCERES a 30 de Julio de 2026. Código Seguro De Verificación: GEN-1a2b-3c4d';

const CARPETA_CIUDADANA =
  'Documento firmado electrónicamente por la Secretaría General Código CSV: ABCD-1234-EFGH Fecha de la consulta: 21/09/2026 12:53 Justificante de titulaciones no universitarias Titular: LUCÍA FERNÁNDEZ GÓMEZ Titulación: IDIOMAS NIVEL INTERMEDIO B2 INGLÉS Escuela Oficial de Idiomas de Cáceres';

const CARTA_EMPRESA =
  'D. ANTONIO PÉREZ RUIZ, en calidad de Administrador Único de EJEMPLO SOFTWARE S.L. INFORMA: Que D. LUCÍA FERNÁNDEZ GÓMEZ, con DNI nº 12345678Z, está contratado como Programador a jornada completa. El contrato comenzó el 1 de mayo de 2026 y continúa vigente. Y para que conste, firmo la presente En Cáceres a 28 de septiembre de 2026';

// Textos de documentos de identidad tal como salen del OCR (columnas mezcladas, fechas con espacios).
const DNI_ANVERSO =
  'ESPAÑA DOCUMENTO NACIONAL DE IDENTIDAD APELLIDOS FERNÁNDEZ GÓMEZ NOMBRE LUCÍA SEXO NACIONALIDAD FECHA DE NACIMIENTO F ESP 09 10 2004 IDESP BAA000589 VALIDEZ 12 05 2031 DNI 12345678Z';
// Rótulos en una fila y fechas en la siguiente: tras "VALIDEZ" viene antes el nacimiento.
const DNI_COLUMNAS =
  'DOCUMENTO NACIONAL DE IDENTIDAD SEXO NACIONALIDAD FECHA DE NACIMIENTO NUM SOPORT VALIDEZ F ESP 09 10 2004 BAA000589 12.05.2031';
// Reverso: zona de lectura mecánica con sus dígitos de control (nacimiento 041009, caducidad 310512).
const DNI_REVERSO =
  'LUGAR DE NACIMIENTO CÁCERES HIJA DE ANTONIO / MARÍA IDESPBAA000589512345678Z<<<<<< 041009 2F3105124ESP<<<<<<<<<<<6 FERNANDEZ<GOMEZ<<LUCIA<<<<<<<<';
const PASAPORTE =
  'PASAPORTE PASSPORT ESPAÑA Apellidos / Surname FERNÁNDEZ GÓMEZ Nombre / Given names LUCÍA Fecha de nacimiento / Date of birth 09 OCT/OCT 2004 Fecha de expedición / Date of issue 03 MAR/MAR 2021 Fecha de caducidad / Date of expiry 03 MAR/MAR 2031';

function analyze(pageTexts: string[], filename = 'documento.pdf'): DocumentAnalysis {
  return analyzeDocument({ filename, pageTexts, today: TODAY });
}

describe('analyzeDocument', () => {
  it('reconoce el informe de vida laboral y su fecha', () => {
    expect(analyze([VIDA_LABORAL], 'certificado.pdf')).toMatchObject({
      kind: 'work_history',
      name: 'Informe de vida laboral (29/09/2026)',
      issuedAt: '2026-09-29',
      socialSecurityNumber: '281234567840',
      idNumber: '12345678Z',
    });
  });

  it('reconoce la resolución de asignación del nº de la Seguridad Social', () => {
    const analysis = analyze([AFILIACION]);
    expect(analysis).toMatchObject({
      kind: 'social_security',
      name: 'Resolución de asignación del nº de la Seguridad Social',
      socialSecurityNumber: '281234567840',
      idNumber: '12345678Z',
    });
    // La fecha de nacimiento no es la de expedición.
    expect(analysis.issuedAt).toBeNull();
    expect(analysis.confidence).toBeGreaterThan(0.8);
  });

  it('distingue el justificante de la cita del informe médico', () => {
    expect(analyze([CITA_MEDICA])).toMatchObject({
      kind: 'medical',
      name: 'Justificante de cita del reconocimiento médico',
      issuedAt: '2026-10-21',
    });
    expect(
      analyze([
        'SERVICIO DE PREVENCIÓN DE RIESGOS LABORALES. Vigilancia de la salud. Tras el reconocimiento médico, el trabajador es APTO para el puesto. Badajoz, 3 de noviembre de 2025',
      ]),
    ).toMatchObject({ kind: 'medical', name: 'Informe médico de aptitud', issuedAt: '2025-11-03' });
  });

  it('reconoce el expediente académico y la titulación', () => {
    expect(analyze([EXPEDIENTE])).toMatchObject({
      kind: 'transcript',
      name: 'Expediente académico (Grado en Ingeniería Informática)',
      issuedAt: null,
    });
  });

  it('clasifica el certificado de título en trámite como título', () => {
    const analysis = analyze([TITULO_EN_TRAMITE]);
    expect(analysis.confidence).toBeGreaterThanOrEqual(0.6);
    expect(analysis).toMatchObject({
      kind: 'degree',
      name: 'Certificado de título en trámite (Grado en Ingeniería Informática en Ingeniería del Software)',
      issuedAt: '2026-07-30',
      idNumber: '12345678Z',
    });
  });

  it('nombra el título con su titulación', () => {
    expect(
      analyze([
        'FELIPE VI, REY DE ESPAÑA, y en su nombre el Rector de la Universidad de Extremadura, expide el presente Título de Graduada en Física por la Universidad de Extremadura. Badajoz, 15 de enero de 2025',
      ]),
    ).toMatchObject({
      kind: 'degree',
      name: 'Título de Graduado en Física',
      issuedAt: '2025-01-15',
    });
  });

  it('deja los justificantes genéricos como certificado', () => {
    expect(analyze([CARPETA_CIUDADANA])).toMatchObject({
      kind: 'certificate',
      name: 'Justificante de titulaciones no universitarias',
      issuedAt: '2026-09-21',
    });
  });

  it('reconoce el certificado de la empresa como contrato', () => {
    expect(analyze([CARTA_EMPRESA])).toMatchObject({
      kind: 'contract',
      issuedAt: '2026-09-28',
    });
  });

  it('usa el nombre del fichero si no hay texto', () => {
    const analysis = analyze([''], 'DNI.pdf');
    expect(analysis).toMatchObject({ kind: 'identity', name: null, issuedAt: null });
    expect(analysis.confidence).toBeGreaterThanOrEqual(0.4);
    expect(analysis.confidence).toBeLessThan(0.8);
    expect(analyze([], 'vida_laboral-2026.pdf').kind).toBe('work_history');
    expect(analyze([], 'Libro de familia.jpg').kind).toBe('family_book');
    expect(analyze([], 'IMG_2034.jpg')).toMatchObject({ kind: null, confidence: 0 });
  });

  it('reconoce otros documentos de identidad y de residencia', () => {
    expect(analyze(['IDESPBAA000589599999999H<<<<<< 0410099F3007292ESP']).kind).toBe('identity');
    expect(analyze(['PASAPORTE PASSPORT P<ESPFERNANDEZ<GOMEZ<<LUCIA<<<<<<<<']).kind).toBe(
      'passport',
    );
    expect(
      analyze([
        'CERTIFICADO DE REGISTRO DE CIUDADANO DE LA UNIÓN Número de Identidad de Extranjero X1234567L',
      ]),
    ).toMatchObject({ kind: 'nie', idNumber: 'X1234567L' });
    expect(
      analyze(['TARJETA DE IDENTIDAD DE EXTRANJERO Autorización de residencia y trabajo']),
    ).toMatchObject({ kind: 'residence_permit', name: 'Tarjeta de identidad de extranjero (TIE)' });
    expect(
      analyze(['Resolución de homologación del título extranjero al título español de Máster'])
        .kind,
    ).toBe('degree_recognition');
  });

  it('no propone un tipo si hay dudas', () => {
    expect(analyze(['Hola, te mando el documento que me pediste.'])).toMatchObject({
      kind: null,
    });
    // Un "certifica" suelto no basta.
    expect(analyze(['El abajo firmante certifica lo anterior.']).kind).toBeNull();
  });

  it('no propone fechas futuras', () => {
    expect(
      analyzeDocument({
        filename: 'x.pdf',
        pageTexts: ['Informe de vida laboral. En Mérida, a 3 de mayo de 2027'],
        today: TODAY,
      }).issuedAt,
    ).toBeNull();
  });

  it('solo da por buenos los números con su dígito de control', () => {
    expect(analyze(['Número de afiliación: 28/12345678/41. DNI 12345678A'])).toMatchObject({
      socialSecurityNumber: null,
      idNumber: null,
    });
    expect(analyze(['NAF 06 87654321 78']).socialSecurityNumber).toBe('068765432178');
    // Sin referencia a la afiliación cerca, doce cifras no son un nº de la Seguridad Social.
    expect(analyze(['Pedido 281234567840']).socialSecurityNumber).toBeNull();
  });
});

describe('analyzeDocument: caducidad', () => {
  it('lee la validez del DNI sin confundirla con el nacimiento', () => {
    expect(analyze([DNI_ANVERSO])).toMatchObject({ kind: 'identity', expiresAt: '2031-05-12' });
    expect(analyze([DNI_COLUMNAS]).expiresAt).toBe('2031-05-12');
    expect(analyze(['DNI 4.0 VÁLIDO HASTA 12/05/2031']).expiresAt).toBe('2031-05-12');
    expect(analyze(['Válido hasta: 12-05-2031']).expiresAt).toBe('2031-05-12');
  });

  it('lee la caducidad de la zona de lectura mecánica y comprueba sus dígitos de control', () => {
    expect(analyze([DNI_REVERSO]).expiresAt).toBe('2031-05-12');
    // Anverso y reverso en un mismo documento: manda la zona de lectura mecánica.
    expect(analyze([DNI_COLUMNAS, DNI_REVERSO]).expiresAt).toBe('2031-05-12');
    // Un dígito de control erróneo (lectura dudosa) no vale.
    expect(analyze(['0410092F3105125ESP<<<<<']).expiresAt).toBeNull();
    // Pasaporte: tras la caducidad va el nº personal, no la nacionalidad.
    expect(
      analyze(['P<ESPFERNANDEZ<GOMEZ<<LUCIA ABC1234560ESP0410092F310512412345678Z<<<<']).expiresAt,
    ).toBe('2031-05-12');
  });

  it('el DNI permanente no caduca', () => {
    expect(analyze(['DOCUMENTO NACIONAL DE IDENTIDAD VALIDEZ PERMANENTE']).expiresAt).toBeNull();
    expect(analyze(['VÁLIDO HASTA: PERMANENTE']).expiresAt).toBeNull();
    // En la zona de lectura mecánica, el permanente lleva 31/12/2099.
    expect(analyze(['IDESPBAA000589<<<<<< 4410090F9912315ESP<<<<']).expiresAt).toBeNull();
  });

  it('lee la caducidad del pasaporte y del TIE', () => {
    expect(analyze([PASAPORTE])).toMatchObject({ kind: 'passport', expiresAt: '2031-03-03' });
    expect(
      analyze([
        'TARJETA DE IDENTIDAD DE EXTRANJERO RESIDENCIA TEMPORAL Y TRABAJO VALIDEZ 30-11-2027',
      ]),
    ).toMatchObject({ kind: 'residence_permit', expiresAt: '2027-11-30' });
  });

  it('no toma por caducidad la expedición ni el nacimiento sin rótulo', () => {
    expect(
      analyze(['FECHA DE NACIMIENTO 12 05 1990. Fecha de expedición: 12/05/2021']),
    ).toMatchObject({ expiresAt: null, issuedAt: '2021-05-12' });
    expect(analyze(['Fecha de expedición: 12/05/2021. Válido hasta el 12/05/2031'])).toMatchObject({
      issuedAt: '2021-05-12',
      expiresAt: '2031-05-12',
    });
    // Una validez sin fecha detrás (la de un certificado) no es una caducidad.
    expect(analyze(['Este certificado tiene una validez de tres meses.']).expiresAt).toBeNull();
  });
});

describe('contentFingerprint', () => {
  it('coincide entre dos descargas del mismo documento', () => {
    const other = VIDA_LABORAL.replaceAll('29/09/2026', '15/10/2026')
      .replace('29 de septiembre', '15 de octubre')
      .replace('19ABTG5A88WQ', '27XKQP3B11ZZ')
      .replace('VINP6-OCSDC-3T34Z-VQW77-NFEAM-4OEYZ', 'ABCD1-EFGH2-IJKL3-MNOP4-QRST5-UVWX6')
      .replace('152 días', '168 días');
    expect(contentFingerprint([VIDA_LABORAL])).not.toBeNull();
    expect(contentFingerprint([other])).toBe(contentFingerprint([VIDA_LABORAL]));
    expect(contentFingerprint([AFILIACION])).not.toBe(contentFingerprint([VIDA_LABORAL]));
  });

  it('no compara textos cortos', () => {
    expect(contentFingerprint(['DNI 12345678Z'])).toBeNull();
    expect(contentFingerprint([])).toBeNull();
  });
});

describe('defaultDocumentName', () => {
  it('quita la extensión', () => {
    expect(defaultDocumentName('Título de grado.pdf')).toBe('Título de grado');
    expect(defaultDocumentName('  .pdf')).toBe('.pdf');
    expect(defaultDocumentName('')).toBe('Documento');
    expect(defaultDocumentName('sin extension')).toBe('sin extension');
  });
});

describe('documentSuggestion', () => {
  const analysis = analyze([VIDA_LABORAL]);
  const document = {
    kind: 'certificate' as const,
    name: 'certificado',
    issuedAt: null,
    originalFilename: 'certificado.pdf',
  };

  it('propone el tipo, el nombre y la fecha', () => {
    expect(documentSuggestion(document, analysis)).toEqual({
      kind: 'work_history',
      name: 'Informe de vida laboral (29/09/2026)',
      issuedAt: '2026-09-29',
      expiresAt: null,
    });
  });

  it('respeta lo que ya ha decidido el usuario', () => {
    expect(
      documentSuggestion(
        { ...document, kind: 'work_history', name: 'Mi vida laboral', issuedAt: '2026-09-01' },
        analysis,
      ),
    ).toBeNull();
    expect(documentSuggestion(document, null)).toBeNull();
  });

  it('solo propone la fecha sola en los tipos de versión única', () => {
    const named = { ...document, name: 'Mi vida laboral' };
    expect(documentSuggestion({ ...named, kind: 'work_history' }, analysis)).toEqual({
      kind: null,
      name: null,
      issuedAt: '2026-09-29',
      expiresAt: null,
    });
    expect(
      documentSuggestion({ ...named, kind: 'contract' }, { ...analysis, kind: 'contract' }),
    ).toBeNull();
  });

  it('propone la caducidad de los documentos de identidad que no la tienen', () => {
    const dni = analyze([DNI_ANVERSO]);
    const identity = { ...document, kind: 'identity' as const, name: 'Mi DNI' };
    expect(documentSuggestion(identity, dni)).toEqual({
      kind: null,
      name: null,
      issuedAt: null,
      expiresAt: '2031-05-12',
    });
    // También si se propone que sea un DNI.
    expect(documentSuggestion({ ...document, kind: 'other' }, dni)?.expiresAt).toBe('2031-05-12');
    // No si ya la tiene o no es un documento que caduque.
    expect(documentSuggestion({ ...identity, expiresAt: '2031-05-12' }, dni)).toBeNull();
    expect(
      documentSuggestion({ ...document, kind: 'degree', name: 'Título' }, { ...dni, kind: null }),
    ).toBeNull();
    // Un análisis anterior a la caducidad no la tiene.
    const { expiresAt: _expiresAt, ...old } = dni;
    expect(documentSuggestion(identity, old)).toBeNull();
  });

  it('pide más seguridad para cambiar un tipo concreto y no lo cambia por el genérico', () => {
    const fromFilename = analyze([''], 'DNI.pdf');
    expect(
      documentSuggestion(
        { ...document, kind: 'other', name: 'DNI', originalFilename: 'DNI.pdf' },
        fromFilename,
      ),
    ).toEqual({ kind: 'identity', name: null, issuedAt: null, expiresAt: null });
    expect(
      documentSuggestion(
        { ...document, kind: 'passport', name: 'DNI', originalFilename: 'DNI.pdf' },
        fromFilename,
      ),
    ).toBeNull();
    expect(
      documentSuggestion(
        { ...document, kind: 'degree', name: 'Inglés', issuedAt: '2026-09-21' },
        analyze([CARPETA_CIUDADANA]),
      ),
    ).toBeNull();
  });
});

describe('newerVersions', () => {
  const version = (id: string, overrides: Partial<VersionedDocument> = {}): VersionedDocument => ({
    id,
    kind: 'work_history',
    issuedAt: null,
    createdAt: '2026-10-01T10:00:00.000Z',
    fingerprint: null,
    ...overrides,
  });

  it('marca las versiones anteriores de los tipos de versión única', () => {
    const result = newerVersions([
      version('julio', { issuedAt: '2026-07-01', createdAt: '2026-10-02T00:00:00.000Z' }),
      version('septiembre', { issuedAt: '2026-09-29' }),
      version('agosto', { issuedAt: '2026-08-15' }),
      version('titulo', { kind: 'degree', issuedAt: '2026-01-01' }),
      version('master', { kind: 'degree', issuedAt: '2026-06-01' }),
    ]);
    expect(Object.fromEntries(result)).toEqual({ julio: 'septiembre', agosto: 'septiembre' });
  });

  it('sin fecha de expedición, usa la de subida', () => {
    const result = newerVersions([
      version('a', { kind: 'medical', createdAt: '2026-09-01T09:00:00.000Z' }),
      version('b', { kind: 'medical', createdAt: '2026-10-01T11:00:00.000Z' }),
    ]);
    expect(Object.fromEntries(result)).toEqual({ a: 'b' });
  });

  it('no confunde las partes subidas a la vez (anverso y reverso del DNI) con versiones', () => {
    const result = newerVersions([
      version('anverso', { kind: 'identity', createdAt: '2026-10-01T09:00:00.000Z' }),
      version('reverso', { kind: 'identity', createdAt: '2026-10-01T09:01:00.000Z' }),
    ]);
    expect(result.size).toBe(0);
  });

  it('reconoce otra descarga del mismo documento aunque tenga otro tipo', () => {
    const result = newerVersions([
      version('vida', { kind: 'work_history', fingerprint: 'abc', issuedAt: '2026-05-10' }),
      version('descarga', {
        kind: 'other',
        fingerprint: 'abc',
        createdAt: '2026-10-02T10:00:00.000Z',
      }),
      version('horas-2024', { kind: 'certificate', fingerprint: 'xyz', issuedAt: '2024-06-10' }),
      version('horas-2025', { kind: 'certificate', fingerprint: 'xyz', issuedAt: '2025-06-10' }),
    ]);
    // Los certificados de méritos con el mismo texto salvo cifras son documentos distintos.
    expect(Object.fromEntries(result)).toEqual({ vida: 'descarga' });
  });

  it('compara la fecha de expedición solo si la tienen los dos', () => {
    const result = newerVersions([
      version('subido-antes', { createdAt: '2026-09-01T10:00:00.000Z' }),
      version('nuevo', { issuedAt: '2026-08-15', createdAt: '2026-10-20T10:00:00.000Z' }),
    ]);
    expect(Object.fromEntries(result)).toEqual({ 'subido-antes': 'nuevo' });
  });
});
