import { describe, expect, it } from 'vitest';
import {
  ageOn,
  EMPTY_TAX_DATA,
  type FamilyMemberData,
  irpfAscendants,
  irpfDescendants,
  missingContractProfileFields,
  missingProfileFields,
  profileInputSchema,
  type ProfileInput,
} from './profile.js';

const empty: ProfileInput = {
  lastNames: null,
  firstName: null,
  dni: null,
  birthDate: null,
  address: null,
  postalCode: null,
  city: null,
  province: null,
  email: null,
  phone: null,
  degree: null,
  idDocumentId: null,
  degreeVerifications: [],
};

describe('profileInputSchema', () => {
  it('acepta un perfil vacío y convierte las cadenas vacías en null', () => {
    const result = profileInputSchema.parse({ ...empty, lastNames: '   ', dni: '' });
    expect(result.lastNames).toBeNull();
    expect(result.dni).toBeNull();
  });

  it('normaliza el DNI y el correo', () => {
    const result = profileInputSchema.parse({
      ...empty,
      dni: '12345678-z',
      email: ' Ana@Example.com ',
    });
    expect(result.dni).toBe('12345678Z');
    expect(result.email).toBe('ana@example.com');
  });

  it('rechaza formatos no válidos', () => {
    const result = profileInputSchema.safeParse({
      ...empty,
      dni: '12345678A',
      postalCode: '6000',
      birthDate: '31/12/1990',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path[0]).sort()).toEqual([
      'birthDate',
      'dni',
      'postalCode',
    ]);
  });
});

describe('missingProfileFields', () => {
  it('lista los campos obligatorios vacíos', () => {
    const profile = profileInputSchema.parse({ ...empty, firstName: 'Ana', dni: '12345678Z' });
    const missing = missingProfileFields(profile);
    expect(missing).toContain('Apellidos');
    expect(missing).toContain('Copia del DNI');
    expect(missing).not.toContain('Nombre');
    expect(missing).not.toContain('DNI/NIE');
  });
});

describe('datos de contratación del perfil', () => {
  it('normaliza el IBAN y el nº de la Seguridad Social', () => {
    const result = profileInputSchema.parse({
      ...empty,
      iban: 'es91 2100 0418 4502 0005 1332',
      socialSecurityRegime: 'general',
      socialSecurityNumber: '28/12345678/40',
    });
    expect(result.iban).toBe('ES9121000418450200051332');
    expect(result.socialSecurityNumber).toBe('281234567840');
    // Sin datos fiscales ni familiares, se completan con los valores vacíos.
    expect(result.tax.familySituation).toBeNull();
    expect(result.familyMembers).toEqual([]);
  });

  it('valida el IBAN, el nº de afiliación (solo del Régimen General) y el NIF del cónyuge', () => {
    const result = profileInputSchema.safeParse({
      ...empty,
      iban: 'ES9121000418450200051333',
      socialSecurityRegime: 'general',
      socialSecurityNumber: '281234567841',
      tax: { ...EMPTY_TAX_DATA, familySituation: 'dependent_spouse' },
    });
    expect(result.error?.issues.map((issue) => issue.path.join('.')).sort()).toEqual([
      'iban',
      'socialSecurityNumber',
      'tax.spouseNif',
    ]);
    // Con MUFACE el número tiene otro formato y no se comprueba.
    expect(
      profileInputSchema.safeParse({
        ...empty,
        socialSecurityRegime: 'muface',
        socialSecurityNumber: '123456789012345',
      }).success,
    ).toBe(true);
  });

  it('pide los datos de los impresos de contratación', () => {
    const missing = missingContractProfileFields(profileInputSchema.parse(empty));
    expect(missing).toContain('IBAN');
    expect(missing).toContain('Lugar de expedición del DNI');
    expect(missing).toContain('Situación familiar (Modelo 145)');
  });
});

describe('familiares del Modelo 145', () => {
  const member = (overrides: Partial<FamilyMemberData>): FamilyMemberData => ({
    lastNames: 'García',
    firstName: 'Pepe',
    relationship: 'child',
    birthDate: '2010-01-01',
    dependent: true,
    livesWithYou: true,
    disability: 'none',
    reducedMobility: false,
    adoptionDate: null,
    exclusiveCustody: false,
    cohabitingDescendants: null,
    ...overrides,
  });

  it('declara los hijos que conviven menores de 25 años o con discapacidad', () => {
    const members = [
      member({ firstName: 'Menor' }),
      member({ firstName: 'Mayor', birthDate: '1995-01-01' }),
      member({
        firstName: 'Mayor con discapacidad',
        birthDate: '1995-01-01',
        disability: 'from33',
      }),
      member({ firstName: 'No convive', livesWithYou: false }),
      member({ firstName: 'Cónyuge', relationship: 'spouse' }),
    ];
    expect(irpfDescendants(members, 2026).map((m) => m.firstName)).toEqual([
      'Menor',
      'Mayor con discapacidad',
    ]);
  });

  it('declara los ascendientes que conviven mayores de 65 años o con discapacidad', () => {
    const members = [
      member({ firstName: 'Abuela', relationship: 'ascendant', birthDate: '1950-06-01' }),
      member({ firstName: 'Madre', relationship: 'ascendant', birthDate: '1965-06-01' }),
    ];
    expect(irpfAscendants(members, 2026).map((m) => m.firstName)).toEqual(['Abuela']);
    expect(ageOn('1961-12-31', '2026-12-31')).toBe(65);
    expect(ageOn('1962-01-01', '2026-12-31')).toBe(64);
  });
});
