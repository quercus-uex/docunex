import {
  CONTRACT_FORM_INFO,
  CONTRACT_SLOT_INFO,
  type ContractFilePart,
  type ContractForm,
  type ContractSlotDocuments,
  contractContext,
  MAX_PACKAGE_BYTES,
  type PackageBlockLayout,
  type PackageFileRole,
  planContractFiles,
  type ValidationIssue,
} from '@docunex/shared';
import { buildContractForms, type ContractForms, fullName, sortableName } from '@docunex/templates';
import {
  renderAdministrativeData,
  renderDegreeAuthorization,
  renderFormalizationRequest,
  renderIncompatibilityDeclaration,
  renderIrpf145,
} from '@docunex/templates/node';
import { PDFDocument } from 'pdf-lib';
import { addOutline, type OutlineItem } from '../pdf/outline.js';
import { GenerationError, type ReadPdf } from './assemble.js';
import { fitWithinLimit, type FitOptions, reducedWarning } from './fit-size.js';
import type { ContractSnapshot, SnapshotDocument } from './snapshot.js';

export interface AssembledFile {
  filename: string;
  role: PackageFileRole;
  data: Uint8Array;
  pageCount: number;
}

export interface AssembledContract {
  files: AssembledFile[];
  /** Partes del primer fichero (el que se firma). */
  layout: PackageBlockLayout[];
  warnings: ValidationIssue[];
}

export interface ContractReaders {
  /** PDF normalizado de un documento (el que se une a otros). */
  readPdf: ReadPdf;
  /** Fichero tal como se subió (los documentos electrónicos originales se adjuntan así). */
  readOriginal: ReadPdf;
}

const RENDERERS: Record<ContractForm, (forms: ContractForms) => Promise<Uint8Array>> = {
  formalization_request: (forms) => renderFormalizationRequest(forms.formalizationRequest),
  degree_authorization: (forms) => renderDegreeAuthorization(forms.degreeAuthorization),
  incompatibility_declaration: (forms) =>
    renderIncompatibilityDeclaration(forms.incompatibilityDeclaration),
  administrative_data: (forms) => renderAdministrativeData(forms.administrativeData),
  irpf_145: (forms) => renderIrpf145(forms.irpf145),
};

/** Nombre de fichero sin caracteres que no admiten Windows o RedSara. */
export function safeFilename(name: string): string {
  return name
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 150);
}

async function load(data: Uint8Array): Promise<PDFDocument> {
  return PDFDocument.load(data, { updateMetadata: false, ignoreEncryption: true });
}

/**
 * Genera los ficheros de la formalización del contrato a partir de la instantánea (ver
 * `planContractFiles`): la solicitud con los impresos y las copias, que se firma; la declaración
 * jurada, sin firmar; y los documentos electrónicos originales, intactos.
 */
export async function assembleContract(
  snapshot: ContractSnapshot,
  { readPdf, readOriginal }: ContractReaders,
  progress: (step: string) => Promise<void> | void = () => {},
  fitOptions: FitOptions = {},
): Promise<AssembledContract> {
  const { profile, position, data } = snapshot;
  const byId = new Map<string, SnapshotDocument>();
  const slotDocuments: ContractSlotDocuments = Object.fromEntries(
    Object.entries(snapshot.documents).map(([slot, documents]) => [
      slot,
      (documents ?? []).map((document) => {
        byId.set(document.id, document);
        return {
          id: document.id,
          name: document.name,
          originalIsPdf: document.originalMime === 'application/pdf',
        };
      }),
    ]),
  );
  const { files: plan } = planContractFiles(contractContext({ data, profile }), slotDocuments);

  await progress('Rellenando los impresos');
  const forms = buildContractForms({
    profile,
    position,
    data,
    date: snapshot.date,
    documents: slotDocuments,
  });
  const rendered = new Map<ContractForm, PDFDocument>();
  for (const part of plan.flatMap((file) => file.parts)) {
    if (part.type === 'form' && !rendered.has(part.form)) {
      rendered.set(part.form, await load(await RENDERERS[part.form](forms)));
    }
  }

  const partTitle = (part: ContractFilePart) =>
    part.type === 'form'
      ? CONTRACT_FORM_INFO[part.form].title
      : `${CONTRACT_SLOT_INFO[part.slot].title}: ${byId.get(part.documentId)!.name}`;

  /** Une las partes de un fichero, con un marcador por parte. */
  const merge = async (parts: ContractFilePart[], read: ReadPdf, title: string) => {
    const output = await PDFDocument.create();
    const layout: PackageBlockLayout[] = [];
    const outline: OutlineItem[] = [];
    for (const [index, part] of parts.entries()) {
      const source =
        part.type === 'form'
          ? rendered.get(part.form)!
          : await load(await read(byId.get(part.documentId)!));
      const first = output.getPageCount();
      for (const page of await output.copyPages(source, source.getPageIndices())) {
        output.addPage(page);
      }
      layout.push({
        number: index + 1,
        title: partTitle(part),
        startPage: first + 1,
        endPage: output.getPageCount(),
      });
      outline.push({ title: partTitle(part), pageIndex: first });
    }
    addOutline(output, outline);
    output.setTitle(title);
    output.setAuthor(fullName(profile));
    output.setSubject(
      `Formalización del contrato de la plaza ${position.code} de la Universidad de Extremadura`,
    );
    output.setCreator('DocUNEx');
    output.setProducer('DocUNEx');
    output.setLanguage('es-ES');
    const pdf = await output.save();
    return { pdf, pageCount: output.getPageCount(), layout };
  };

  const name = sortableName(profile);
  const files: AssembledFile[] = [];
  const warnings: ValidationIssue[] = [];
  let layout: PackageBlockLayout[] = [];
  await progress('Uniendo los documentos');
  for (const [index, file] of plan.entries()) {
    const number = String(index + 1).padStart(2, '0');
    if (file.role === 'original') {
      const part = file.parts[0]!;
      const document = byId.get(part.type === 'document' ? part.documentId : '')!;
      const original = await readOriginal(document);
      files.push({
        filename: safeFilename(`${number} ${document.name}.pdf`),
        role: 'original',
        data: original,
        pageCount: document.pageCount ?? (await load(original)).getPageCount(),
      });
      continue;
    }
    const title = `${file.title} - ${position.code}${name ? ` - ${name}` : ''}`;
    if (file.role === 'unsigned') {
      const merged = await merge(file.parts, readPdf, title);
      files.push({
        filename: safeFilename(`${number} ${title}.pdf`),
        role: 'unsigned',
        data: merged.pdf,
        pageCount: merged.pageCount,
      });
      continue;
    }
    const { result, reduced } = await fitWithinLimit(
      readPdf,
      (read) => merge(file.parts, read, title),
      progress,
      fitOptions,
    );
    warnings.push(
      ...reducedWarning(
        [...reduced].map(([id, sizes]) => ({ name: byId.get(id)!.name, ...sizes })),
      ),
    );
    if (result.pdf.length > MAX_PACKAGE_BYTES) {
      warnings.push({
        code: 'SIZE_OVER_LIMIT',
        message: `"${file.title}" ocupa ${(result.pdf.length / 1e6).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB aun recomprimiendo las imágenes, y RedSara admite 10 MB por fichero. Sustituye los documentos más pesados por versiones más ligeras.`,
      });
    }
    layout = result.layout;
    files.push({
      filename: safeFilename(`${number} ${title}.pdf`),
      role: 'signed',
      data: result.pdf,
      pageCount: result.pageCount,
    });
  }
  if (files[0]?.role !== 'signed') {
    throw new GenerationError('Falta la solicitud de formalización');
  }
  return { files, layout, warnings };
}
