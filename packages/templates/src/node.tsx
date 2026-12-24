/**
 * Renderizado en Node (`@docunex/templates/node`): lo usa la API para generar el expediente. Va en un
 * punto de entrada aparte porque `renderToBuffer` no existe en la versión de react-pdf del navegador.
 */
import { readFile } from 'node:fs/promises';
import { renderToBuffer } from '@react-pdf/renderer';
import type { ReactElement } from 'react';
import { AnnexIII } from './annex/AnnexIII.js';
import { DegreeAuthorization } from './contract/DegreeAuthorization.js';
import { FormalizationRequest } from './contract/FormalizationRequest.js';
import { IncompatibilityDeclaration } from './contract/IncompatibilityDeclaration.js';
import type {
  AdministrativeDataModel,
  DegreeAuthorizationModel,
  FormalizationRequestModel,
  IncompatibilityDeclarationModel,
  Irpf145Model,
} from './contract/models.js';
import { CvDocument } from './cv/CvDocument.js';
import { FONT_FILES, OFFICIAL_FORM_FILES } from './files.js';
import type { CvModel } from './cv/model.js';
import { IndexSheet } from './index-sheet/IndexSheet.js';
import type { AnnexIIIModel, IndexSheetModel, SeparatorModel } from './models.js';
import { fillAdministrativeData } from './official/administrative-data.js';
import { fillIrpf145 } from './official/irpf-145.js';
import { Separator } from './separator/Separator.js';

function render(element: ReactElement): Promise<Buffer> {
  // oxlint-disable-next-line typescript/no-explicit-any -- renderToBuffer exige un <Document>.
  return renderToBuffer(element as any);
}

export const renderAnnexIII = (model: AnnexIIIModel) => render(<AnnexIII model={model} />);
export const renderCv = (model: CvModel) => render(<CvDocument model={model} />);
export const renderIndexSheet = (model: IndexSheetModel) => render(<IndexSheet model={model} />);
export const renderSeparator = (model: SeparatorModel) => render(<Separator model={model} />);

export const renderFormalizationRequest = (model: FormalizationRequestModel) =>
  render(<FormalizationRequest model={model} />);
export const renderDegreeAuthorization = (model: DegreeAuthorizationModel) =>
  render(<DegreeAuthorization model={model} />);
export const renderIncompatibilityDeclaration = (model: IncompatibilityDeclarationModel) =>
  render(<IncompatibilityDeclaration model={model} />);

/** Lee del disco el impreso oficial y la fuente con la que se rellena. */
async function officialForm(file: string): Promise<[Uint8Array, Uint8Array]> {
  return Promise.all([readFile(file), readFile(FONT_FILES.sans)]);
}

export async function renderAdministrativeData(model: AdministrativeDataModel): Promise<Buffer> {
  const [template, font] = await officialForm(OFFICIAL_FORM_FILES.administrativeData);
  return Buffer.from(await fillAdministrativeData(template, font, model));
}

export async function renderIrpf145(model: Irpf145Model): Promise<Buffer> {
  const [template, font] = await officialForm(OFFICIAL_FORM_FILES.irpf145);
  return Buffer.from(await fillIrpf145(template, font, model));
}
