import type { ContractForm } from '@docunex/shared';
import {
  type ContractForms,
  DegreeAuthorization,
  fillAdministrativeData,
  fillIrpf145,
  FONT_FILES,
  FormalizationRequest,
  IncompatibilityDeclaration,
  OFFICIAL_FORM_FILES,
} from '@docunex/templates';
import { useMemo } from 'react';
import { PdfFrame } from './PdfFrame';

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`No se pudo descargar ${url}`);
  return new Uint8Array(await response.arrayBuffer());
}

/** Vista previa de un impreso de la formalización del contrato con los datos actuales. */
export default function ContractFormPreview({
  form,
  forms,
  fileName,
}: {
  form: ContractForm;
  forms: ContractForms;
  fileName: string;
}) {
  const document = useMemo(() => {
    switch (form) {
      case 'formalization_request':
        return <FormalizationRequest model={forms.formalizationRequest} />;
      case 'degree_authorization':
        return <DegreeAuthorization model={forms.degreeAuthorization} />;
      case 'incompatibility_declaration':
        return <IncompatibilityDeclaration model={forms.incompatibilityDeclaration} />;
      // Los impresos oficiales se rellenan sobre el PDF original, en el navegador.
      case 'administrative_data':
        return async () =>
          fillAdministrativeData(
            await fetchBytes(OFFICIAL_FORM_FILES.administrativeData),
            await fetchBytes(FONT_FILES.sans),
            forms.administrativeData,
          );
      case 'irpf_145':
        return async () =>
          fillIrpf145(
            await fetchBytes(OFFICIAL_FORM_FILES.irpf145),
            await fetchBytes(FONT_FILES.sans),
            forms.irpf145,
          );
    }
  }, [form, forms]);

  return <PdfFrame document={document} fileName={fileName} />;
}
