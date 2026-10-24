import { DOCUMENT_KIND_LABELS, type DocumentKind } from '@docunex/shared';
import { MULTI_PAGE_KINDS } from './kinds';

/** Mueve el elemento `index` una posición arriba (-1) o abajo (1). */
export function moveItem<T>(items: readonly T[], index: number, offset: -1 | 1): T[] {
  const target = index + offset;
  if (target < 0 || target >= items.length) return [...items];
  const next = [...items];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item!);
  return next;
}

export function isImageFile(file: File): boolean {
  return file.type.startsWith('image/');
}

/** Si se suben para un tipo que suele tener varias páginas sueltas (DNI, libro de familia…). */
export function isMultiPageKind(kind: DocumentKind | undefined): boolean {
  return kind !== undefined && MULTI_PAGE_KINDS.includes(kind);
}

/**
 * Si hay que preguntar si varios ficheros son un documento o varios: cuando hay alguna imagen (fotos
 * de las páginas) o se suben para un tipo de varias páginas. Varios PDF sueltos son, casi siempre,
 * documentos distintos: se suben sin preguntar.
 */
export function asksToCombine(files: readonly File[], kind: DocumentKind | undefined): boolean {
  return files.length > 1 && (files.some(isImageFile) || isMultiPageKind(kind));
}

/** Nombre del documento hecho con fotos: el del tipo, si se sabe. */
export function photoDocumentName(kind: DocumentKind | undefined): string {
  return kind && kind !== 'other' ? DOCUMENT_KIND_LABELS[kind] : 'Documento fotografiado';
}

/**
 * Las fotos de la cámara llegan como «image.jpg» o con un número: se nombran como el documento
 * («DNI o documento de identidad (2).jpg») para que el nombre propuesto tenga sentido.
 */
export function renamePhoto(file: File, base: string, index: number): File {
  const extension = /\.[a-z0-9]{2,5}$/i.exec(file.name)?.[0] ?? '.jpg';
  const name = `${base}${index > 0 ? ` (${index + 1})` : ''}${extension}`;
  return new File([file], name, { type: file.type, lastModified: file.lastModified });
}
