import type { DocumentDto, ProcedureDto, ProfileDto } from '@docunex/shared';
import { documentsToReview } from '../documents/kinds';

export interface WelcomeStep {
  title: string;
  description: string;
  done: boolean;
  action: string;
  to: string;
}

/** Los tres pasos de la bienvenida y si ya están hechos. */
export function welcomeSteps(
  documents: readonly DocumentDto[],
  procedures: readonly ProcedureDto[],
  profile: ProfileDto | undefined,
): WelcomeStep[] {
  const toReview = documentsToReview(documents).length;
  const processing = documents.some((document) => document.status === 'processing');
  const profileReady = Boolean(profile?.firstName && profile.lastNames && profile.dni);
  return [
    {
      title: 'Sube tu DNI y otros documentos',
      description: 'Títulos, vida laboral… Se suben una vez y sirven para todos los trámites.',
      done: documents.length > 0,
      action: 'Subir documentos',
      to: '/documentos',
    },
    {
      title: 'Revisa lo que hemos leído',
      description:
        'Te proponemos el tipo y la fecha de cada documento y tus datos personales: acéptalos o corrígelos.',
      done: documents.length > 0 && !processing && toReview === 0 && profileReady,
      action: toReview > 0 || documents.length === 0 ? 'Revisar documentos' : 'Revisar mi perfil',
      to: toReview > 0 || documents.length === 0 ? '/documentos#revisar' : '/perfil',
    },
    {
      title: 'Empieza tu trámite',
      description: 'Elige la plaza y qué quieres presentar: la solicitud PCI o el contrato.',
      done: procedures.length > 0,
      action: 'Empezar un trámite',
      to: '/tramites?nuevo=',
    },
  ];
}
