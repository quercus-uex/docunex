import { z } from 'zod';
import { nullableText } from './common.js';
import { MAX_PACKAGE_BYTES, type ProcedureKind } from './procedures.js';

/** Registro electrónico general (RedSara) y sus límites por asiento. */
export const REDSARA = {
  url: 'https://rec.redsara.es',
  maxFileBytes: MAX_PACKAGE_BYTES,
  maxTotalBytes: 15 * 1000 * 1000,
  maxFiles: 5,
} as const;

/** Organismo destinatario de un asiento, tal como se busca en RedSara. */
export interface RegistryDestination {
  administrationLevel: string;
  region: string;
  /** Texto que se busca y se selecciona. */
  organism: string;
  /** Código DIR3, para comprobar que es el organismo correcto. */
  organismCode: string;
}

export const REGISTRY_DESTINATIONS: Record<ProcedureKind, RegistryDestination> = {
  // Según las instrucciones de la convocatoria PCI; es el código que figura al pie del Anexo III.
  pci_application: {
    administrationLevel: 'Universidades',
    region: 'Extremadura',
    organism: 'Vicerrectorado de Investigación y Transferencia',
    organismCode: 'U00200011',
  },
  // Según la página de registro electrónico del Servicio de Gestión de RRHH de la Investigación.
  contract_formalization: {
    administrationLevel: 'Universidades',
    region: 'Extremadura',
    organism: 'Sección de Gestión de RRHH de la Investigación',
    organismCode: 'U00200171',
  },
};

/** Asunto del asiento en RedSara. */
export function registrySubject(kind: ProcedureKind, position: { code: string }): string {
  switch (kind) {
    case 'pci_application':
      return position.code;
    case 'contract_formalization':
      return `Formalización del contrato - plaza ${position.code}`;
  }
}

/** Cuerpo de `POST /procedures/:id/registry-entries` y `PATCH …/registry-entries/:entryId`. */
export const registryEntryInputSchema = z.object({
  number: z.string().trim().min(1, 'Obligatorio').max(100, 'Máximo 100 caracteres'),
  registeredAt: z.iso.datetime({ offset: true, message: 'Fecha y hora no válidas' }),
  notes: nullableText(2000).optional().default(null),
});

export type RegistryEntryInput = z.input<typeof registryEntryInputSchema>;

/** Estados a los que se puede pasar a mano con `PATCH /procedures/:id/status`. */
export const procedureStatusSchema = z.object({
  status: z.enum(['registered', 'closed'], 'Estado no válido'),
});

export interface RegistryEntryDto {
  id: string;
  /** Nº de registro que da RedSara. */
  number: string;
  registeredAt: string;
  notes: string | null;
  /** Expediente que se presentó. */
  packageId: string;
  packageVersion: number;
  createdAt: string;
}
