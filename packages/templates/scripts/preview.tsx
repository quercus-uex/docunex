/**
 * Genera los PDF de ejemplo en `preview/` para compararlos a ojo con los de `referencias/`:
 * `pnpm templates:preview`.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderToBuffer } from '@react-pdf/renderer';
import type { ReactElement } from 'react';
import {
  renderAdministrativeData,
  renderDegreeAuthorization,
  renderFormalizationRequest,
  renderIncompatibilityDeclaration,
  renderIrpf145,
} from '../src/node.js';
import {
  AnnexIII,
  CvDocument,
  EXAMPLE_CONTRACT_FORMS,
  EXAMPLE_ANNEX,
  EXAMPLE_CV_FULL,
  EXAMPLE_CV_SPARSE,
  EXAMPLE_INDEX,
  EXAMPLE_SEPARATORS,
  IndexSheet,
  Separator,
} from '../src/index.js';

const outDir = join(import.meta.dirname, '..', 'preview');

const documents: Record<string, () => ReactElement> = {
  'anexo-iii.pdf': () => <AnnexIII model={EXAMPLE_ANNEX} />,
  'cv-completo.pdf': () => <CvDocument model={EXAMPLE_CV_FULL} />,
  'cv-con-huecos.pdf': () => <CvDocument model={EXAMPLE_CV_SPARSE} />,
  'hoja-indice.pdf': () => <IndexSheet model={EXAMPLE_INDEX} />,
  ...Object.fromEntries(
    EXAMPLE_SEPARATORS.map((model) => [
      `separador-${model.number}.pdf`,
      () => <Separator model={model} />,
    ]),
  ),
};

/** Impresos de la formalización del contrato (los oficiales se rellenan sobre el PDF original). */
const contractForms: Record<string, () => Promise<Uint8Array>> = {
  'contrato-1-solicitud-formalizacion.pdf': () =>
    renderFormalizationRequest(EXAMPLE_CONTRACT_FORMS.formalizationRequest),
  'contrato-2-autorizacion-titulos.pdf': () =>
    renderDegreeAuthorization(EXAMPLE_CONTRACT_FORMS.degreeAuthorization),
  'contrato-3-declaracion-jurada.pdf': () =>
    renderIncompatibilityDeclaration(EXAMPLE_CONTRACT_FORMS.incompatibilityDeclaration),
  'contrato-4-datos-administrativos.pdf': () =>
    renderAdministrativeData(EXAMPLE_CONTRACT_FORMS.administrativeData),
  'contrato-5-modelo-145.pdf': () => renderIrpf145(EXAMPLE_CONTRACT_FORMS.irpf145),
};

await mkdir(outDir, { recursive: true });
for (const [name, render] of Object.entries(documents)) {
  // oxlint-disable-next-line typescript/no-explicit-any -- renderToBuffer exige un <Document>.
  await writeFile(join(outDir, name), await renderToBuffer(render() as any));
  console.log(`preview/${name}`);
}
for (const [name, render] of Object.entries(contractForms)) {
  await writeFile(join(outDir, name), await render());
  console.log(`preview/${name}`);
}
