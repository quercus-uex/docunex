import { z } from 'zod';
import { isoDateSchema, nullableFormat, nullableText } from './common.js';
import type { ProcedureKind, ProcedureStatus } from './procedures.js';
import type { PositionUexStatus } from './uex-positions.js';

/** Identificador de una plaza PCI: `IN` + 6 dígitos. */
export const POSITION_CODE_PATTERN = /^IN\d{6}$/;

export const positionCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(POSITION_CODE_PATTERN, 'Código de plaza no válido: "IN" y 6 dígitos (IN123456)');

/** Cuerpo de `POST /positions` y `PUT /positions/:id`. */
export const positionInputSchema = z.object({
  code: positionCodeSchema,
  /** Fecha de la resolución de la convocatoria (Anexo III). Obligatoria para generar. */
  resolutionDate: nullableFormat(isoDateSchema),
  title: nullableText(255),
  area: nullableText(255),
  department: nullableText(255).optional().default(null),
  center: nullableText(255).optional().default(null),
  /** Fin del plazo de presentación. */
  deadline: nullableFormat(isoDateSchema),
  notes: nullableText(2000),
});

export type PositionInput = z.input<typeof positionInputSchema>;
export type PositionData = z.output<typeof positionInputSchema>;

/** Resumen de un trámite en la ficha de su plaza. */
export interface PositionProcedureDto {
  id: string;
  kind: ProcedureKind;
  status: ProcedureStatus;
  deadline: string | null;
}

export interface PositionDto extends PositionData {
  id: string;
  /** Trámites de esta plaza, del más antiguo al más reciente. */
  procedures: PositionProcedureDto[];
  /** Última consulta a la web de la UEx; `null` si la plaza no se ha encontrado nunca allí. */
  uexStatus: PositionUexStatus | null;
  createdAt: string;
  updatedAt: string;
}
