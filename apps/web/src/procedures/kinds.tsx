import {
  contractContext,
  contractRequirements,
  type ProcedureDto,
  type ProcedureDtoOf,
  type ProfileDto,
  type ValidationResult,
} from '@docunex/shared';
import type { ReactNode } from 'react';
import { ContractDocumentsStep } from './contract/ContractDocumentsStep';
import { SituationStep } from './contract/SituationStep';
import { MeritsStep } from './pci/MeritsStep';
import { PciDataStep } from './pci/PciDataStep';
import { RequirementsStep } from './pci/RequirementsStep';
import { ReviewStep } from './steps/ReviewStep';
import { SubmitStep } from './steps/SubmitStep';

export type StepKey =
  'situation' | 'documents' | 'data' | 'requirements' | 'merits' | 'review' | 'submit';

export interface StepProps<P extends ProcedureDto = ProcedureDto> {
  procedure: P;
  /** Registrado o cerrado: solo lectura. */
  locked: boolean;
  onNext: () => void;
  onBack: () => void;
  /** Salta a otro paso; `focus` señala qué abrir en él (p. ej. un hueco de documentos). */
  goTo: (step: StepKey, focus?: string) => void;
  /** Lo que hay que abrir al llegar a este paso desde otro, o `null`. */
  focus: string | null;
}

export interface StepDef {
  key: StepKey;
  label: string;
  /** Pista de progreso bajo el nombre del paso ("3 de 5 listos"). */
  hint?: string;
  render: (props: StepProps) => ReactNode;
}

/** Datos ya cargados con los que se calculan las pistas de progreso. */
export interface StepHintContext {
  profile: ProfileDto | undefined;
  validation: ValidationResult | undefined;
}

function contractDocumentsHint(
  procedure: ProcedureDtoOf<'contract_formalization'>,
  profile: ProfileDto | undefined,
): string | undefined {
  if (!profile) return undefined;
  const required = contractRequirements(contractContext({ data: procedure.data, profile })).flatMap(
    (requirement) =>
      requirement.type === 'document' && requirement.required ? [requirement.slot] : [],
  );
  const ready = required.filter((slot) => (procedure.documents[slot]?.length ?? 0) > 0).length;
  return `${ready} de ${required.length} listos`;
}

function reviewHint(validation: ValidationResult | undefined): string | undefined {
  if (!validation) return undefined;
  const count = validation.errors.length;
  if (count === 0) return 'Todo listo';
  return count === 1 ? '1 cosa por corregir' : `${count} cosas por corregir`;
}

function submitHint(procedure: ProcedureDto, validation: ValidationResult | undefined): string {
  const entry = procedure.registryEntries[0];
  if (procedure.status === 'closed') return 'Cerrado';
  if (entry) return 'Registrado';
  const pkg = procedure.latestPackage;
  if (pkg?.status === 'queued' || pkg?.status === 'running') return 'Generando…';
  if (pkg?.status === 'done') return validation?.outdated ? 'Hay cambios sin generar' : 'Generado';
  return 'Pendiente';
}

/** Pasos propios de cada tipo de trámite, antes de los comunes (revisar y presentar). */
function kindSteps(procedure: ProcedureDto, context: StepHintContext): StepDef[] {
  switch (procedure.kind) {
    case 'pci_application': {
      const cast = (props: StepProps) => ({
        ...props,
        procedure: props.procedure as ProcedureDtoOf<'pci_application'>,
      });
      const requirements = procedure.documents.requirements?.length ?? 0;
      return [
        {
          key: 'data',
          label: 'Datos',
          hint: procedure.position.code,
          render: (props) => <PciDataStep {...cast(props)} />,
        },
        {
          key: 'requirements',
          label: 'Requisitos',
          hint:
            requirements === 0
              ? 'Sin documentos'
              : requirements === 1
                ? '1 documento'
                : `${requirements} documentos`,
          render: (props) => <RequirementsStep {...props} />,
        },
        {
          key: 'merits',
          label: 'Méritos',
          hint: `${procedure.meritIds.length} seleccionados`,
          render: (props) => <MeritsStep {...props} />,
        },
      ];
    }
    case 'contract_formalization': {
      const cast = (props: StepProps) => ({
        ...props,
        procedure: props.procedure as ProcedureDtoOf<'contract_formalization'>,
      });
      return [
        {
          key: 'situation',
          label: 'Tu situación',
          hint: procedure.position.code,
          render: (props) => <SituationStep {...cast(props)} />,
        },
        {
          key: 'documents',
          label: 'Documentos',
          hint: contractDocumentsHint(procedure, context.profile),
          render: (props) => <ContractDocumentsStep {...cast(props)} />,
        },
      ];
    }
  }
}

/** Todos los pasos del asistente de un trámite. */
export function procedureSteps(procedure: ProcedureDto, context: StepHintContext): StepDef[] {
  return [
    ...kindSteps(procedure, context),
    {
      key: 'review',
      label: 'Revisar',
      hint: reviewHint(context.validation),
      render: (props) => <ReviewStep {...props} />,
    },
    {
      key: 'submit',
      label: 'Presentar',
      hint: submitHint(procedure, context.validation),
      render: (props) => <SubmitStep {...props} />,
    },
  ];
}
