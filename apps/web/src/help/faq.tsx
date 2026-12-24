import {
  CONTRACT_DEADLINE_BUSINESS_DAYS,
  CONTRACT_FORM_INFO,
  CONTRACT_FORMS,
  CONTRACT_INFO_URL,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_FILES,
  PROCEDURE_KIND_INFO,
  type ProcedureKind,
  REDSARA,
  REGISTRY_DESTINATIONS,
} from '@docunex/shared';
import { List, Text } from '@mantine/core';
import type { ReactNode } from 'react';
import { formatMegabytes } from '../utils/format';
import type { StepKey } from '../procedures/kinds';
import { External, Internal } from './links';

/**
 * Preguntas frecuentes de `/ayuda`. Solo cuentan lo que hace DocUNEx y lo que ya explican sus
 * pantallas (la guía de registro, los huecos de documentos…): si cambia el comportamiento, cámbialo
 * también aquí.
 */

export type HelpSectionId =
  | 'primeros-pasos'
  | 'documentos'
  | 'solicitud-pci'
  | 'contrato'
  | 'firmar-registrar'
  | 'privacidad';

export interface FaqItem {
  id: string;
  question: string;
  answer: ReactNode;
}

export interface HelpSection {
  id: HelpSectionId;
  title: string;
  items: FaqItem[];
}

const pci = REGISTRY_DESTINATIONS.pci_application;
const contract = REGISTRY_DESTINATIONS.contract_formalization;

export const HELP_SECTIONS: HelpSection[] = [
  {
    id: 'primeros-pasos',
    title: 'Primeros pasos',
    items: [
      {
        id: 'que-es',
        question: '¿Qué hace DocUNEx?',
        answer: (
          <Text>
            Prepara la documentación de tus trámites con la Universidad de Extremadura a partir de
            tus datos, documentos y méritos: la{' '}
            {PROCEDURE_KIND_INFO.pci_application.label.toLowerCase()} y la{' '}
            {PROCEDURE_KIND_INFO.contract_formalization.label.toLowerCase()}. Te da los ficheros
            listos para firmar y presentar en el registro electrónico. La firma y el registro los
            haces tú: DocUNEx no presenta nada en tu nombre.
          </Text>
        ),
      },
      {
        id: 'por-donde-empiezo',
        question: '¿Por dónde empiezo?',
        answer: (
          <List type="ordered" spacing={4}>
            <List.Item>
              Sube tus documentos en <Internal to="/documentos">Documentos</Internal>: DNI, títulos,
              vida laboral…
            </List.Item>
            <List.Item>
              Revisa lo que DocUNEx ha leído en ellos y completa tu{' '}
              <Internal to="/perfil">perfil</Internal>.
            </List.Item>
            <List.Item>
              Empieza un trámite en <Internal to="/tramites">Trámites</Internal> eligiendo la plaza.
            </List.Item>
          </List>
        ),
      },
      {
        id: 'una-vez',
        question: '¿Tengo que escribir mis datos en cada trámite?',
        answer: (
          <Text>
            No. Tus datos del perfil rellenan todos los impresos, y tus documentos y méritos se
            reutilizan en todos los trámites. Se escriben una vez.
          </Text>
        ),
      },
      {
        id: 'guardar',
        question: '¿Tengo que guardar los cambios?',
        answer: <Text>No: los cambios se guardan solos mientras escribes.</Text>,
      },
      {
        id: 'plazas',
        question: '¿Cómo añado la plaza a la que me presento?',
        answer: (
          <Text>
            En <Internal to="/plazas">Plazas</Internal>: búscala en la web de convocatorias de la
            UEx para traer sus datos y seguir en qué fase está, o añádela a mano. Desde cada plaza
            puedes empezar sus trámites.
          </Text>
        ),
      },
    ],
  },
  {
    id: 'documentos',
    title: 'Documentos',
    items: [
      {
        id: 'formatos',
        question: '¿Qué ficheros puedo subir?',
        answer: (
          <Text>
            PDF o imágenes (JPG, PNG, TIFF o WebP), hasta {MAX_UPLOAD_FILES} ficheros a la vez de{' '}
            {Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB cada uno. Las imágenes se convierten a
            PDF.
          </Text>
        ),
      },
      {
        id: 'fotos',
        question: '¿Vale una foto hecha con el móvil?',
        answer: (
          <Text>
            Sí. Hazla con buena luz, con el documento entero, plano y sin reflejos. Si la imagen no
            tiene texto seleccionable, DocUNEx lo reconoce en el propio servidor para proponerte de
            qué documento se trata. Para presentar originales electrónicos (vida laboral, títulos
            con firma electrónica…), sube el PDF descargado de la sede, no una foto.
          </Text>
        ),
      },
      {
        id: 'propuestas',
        question: '¿Qué son las propuestas de los documentos?',
        answer: (
          <Text>
            DocUNEx lee cada documento que subes y te propone su tipo, un nombre y la fecha. También
            compara el DNI o el nº de la Seguridad Social que encuentra con los de tu perfil. Nunca
            cambia nada por su cuenta: tú aceptas o descartas cada propuesta en{' '}
            <Internal to="/documentos#revisar">Documentos</Internal>.
          </Text>
        ),
      },
      {
        id: 'versiones',
        question: '¿Qué pasa si subo una versión más reciente?',
        answer: (
          <Text>
            De algunos documentos solo vale el último (el DNI en vigor, la vida laboral
            actualizada…). Si subes uno nuevo, o uno con el mismo contenido salvo fechas y códigos,
            DocUNEx marca el anterior como versión antigua para que uses el nuevo en tus trámites.
          </Text>
        ),
      },
      {
        id: 'originales',
        question: '¿Qué es un documento electrónico original?',
        answer: (
          <Text>
            Un PDF que lleva firma electrónica incrustada o un código de verificación (CSV) para
            comprobarlo en la sede que lo emitió. En la formalización del contrato se presentan tal
            cual, sin modificarlos ni firmarlos, para que la firma siga siendo válida.
          </Text>
        ),
      },
      {
        id: 'borrar',
        question: '¿Por qué no puedo borrar un documento?',
        answer: (
          <Text>
            Porque lo usa algún mérito o trámite. Quítalo de ahí antes de borrarlo. Los trámites ya
            generados conservan su copia.
          </Text>
        ),
      },
    ],
  },
  {
    id: 'solicitud-pci',
    title: 'Solicitud de plaza PCI',
    items: [
      {
        id: 'que-genera',
        question: '¿Qué se genera?',
        answer: (
          <Text>
            {PROCEDURE_KIND_INFO.pci_application.output} Se ajusta al límite de RedSara de{' '}
            {formatMegabytes(REDSARA.maxFileBytes)} por fichero.
          </Text>
        ),
      },
      {
        id: 'pasos',
        question: '¿Qué hago en cada paso?',
        answer: (
          <List spacing={4}>
            <List.Item>
              <strong>Datos</strong>: comprueba la plaza y la fecha de la solicitud.
            </List.Item>
            <List.Item>
              <strong>Requisitos</strong>: el título, la homologación o la certificación académica
              que acreditan los requisitos de la plaza.
            </List.Item>
            <List.Item>
              <strong>Méritos</strong>: al crear la solicitud se seleccionan todos tus méritos;
              quita los que no quieras incluir.
            </List.Item>
            <List.Item>
              <strong>Revisar</strong> y <strong>Presentar</strong>: corrige lo que falte, genera el
              PDF y sigue la guía para registrarlo.
            </List.Item>
          </List>
        ),
      },
      {
        id: 'cvn',
        question: '¿Puedo traer mis méritos del CVN?',
        answer: (
          <Text>
            Sí. En <Internal to="/meritos">Méritos</Internal>, junto a «Añadir mérito», elige
            «Importar desde el CVN» y sube el PDF de tu currículum normalizado de la FECYT. DocUNEx
            te propone los méritos que encuentra, marca los que ya tienes y los que necesitan algún
            dato más, y solo añade los que tú elijas.
          </Text>
        ),
      },
      {
        id: 'puntuacion',
        question: '¿La puntuación que aparece es la definitiva?',
        answer: (
          <Text>
            No. Es una estimación según el baremo: una parte es fija y otra depende de la valoración
            de la comisión. Sirve para orientarte al elegir los méritos.
          </Text>
        ),
      },
      {
        id: 'demasiado-grande',
        question: '¿Y si el PDF pasa de 10 MB?',
        answer: (
          <Text>
            DocUNEx recomprime las imágenes de los justificantes para que quepa. Si aun así pasa del
            límite, quita méritos o sustituye los documentos más pesados y vuelve a generarlo.
          </Text>
        ),
      },
      {
        id: 'otra-convocatoria',
        question: '¿Puedo reutilizar una solicitud para otra convocatoria?',
        answer: (
          <Text>
            Sí. En la solicitud, abre el menú «…» y elige «Usar para otra convocatoria». Se crea un
            borrador para la plaza nueva con los mismos méritos y documentos de requisitos; la
            fecha, el plazo y los textos se preparan para la plaza nueva. La solicitud original no
            cambia.
          </Text>
        ),
      },
      {
        id: 'cambios',
        question: '¿Puedo cambiar algo después de generarla?',
        answer: (
          <Text>
            Sí, hasta que anotes el número de registro: cambia lo que necesites y vuelve a
            generarla. Una vez registrada se puede consultar, pero ya no se modifica.
          </Text>
        ),
      },
    ],
  },
  {
    id: 'contrato',
    title: 'Formalización del contrato',
    items: [
      {
        id: 'cuando',
        question: '¿Cuándo tengo que presentarla?',
        answer: (
          <Text>
            Cuando te proponen para la plaza. El plazo es de {CONTRACT_DEADLINE_BUSINESS_DAYS} días
            hábiles desde el día siguiente a la publicación del acta: indica la fecha del acta y
            DocUNEx calcula el último día. Compruébalo, porque no tiene en cuenta los festivos
            locales.
          </Text>
        ),
      },
      {
        id: 'impresos',
        question: '¿Qué impresos rellena DocUNEx?',
        answer: (
          <List spacing={4}>
            {CONTRACT_FORMS.map((form) => (
              <List.Item key={form}>{CONTRACT_FORM_INFO[form].title}</List.Item>
            ))}
          </List>
        ),
      },
      {
        id: 'documentos-contrato',
        question: '¿Qué documentos tengo que aportar?',
        answer: (
          <Text>
            Depende de tu situación (nacionalidad, tipo de contrato, dónde obtuviste el título…),
            que indicas en el primer paso. DocUNEx te propone los documentos que ya tienes para cada
            apartado y tú los confirmas. Las instrucciones completas están en la{' '}
            <External href={CONTRACT_INFO_URL}>
              página del Servicio de Gestión de RRHH de la Investigación
            </External>
            .
          </Text>
        ),
      },
      {
        id: 'reconocimiento-medico',
        question: '¿Y si todavía no tengo el reconocimiento médico?',
        answer: (
          <Text>
            Indícalo en «Tu situación» y aporta el justificante de haber pedido cita previa en lugar
            del informe de aptitud.
          </Text>
        ),
      },
      {
        id: 'varios-ficheros',
        question: '¿Por qué se generan varios ficheros?',
        answer: (
          <List spacing={4}>
            <List.Item>
              La solicitud de formalización con los impresos y las copias de tus documentos: se
              firma.
            </List.Item>
            <List.Item>
              La declaración jurada de incompatibilidades: se presenta sin firmar ni fechar, porque
              se firma en el acto de formalización del contrato.
            </List.Item>
            <List.Item>
              Los documentos electrónicos originales: se adjuntan tal cual, cada uno en su fichero.
            </List.Item>
          </List>
        ),
      },
    ],
  },
  {
    id: 'firmar-registrar',
    title: 'Firmar y registrar',
    items: [
      {
        id: 'como-firmo',
        question: '¿Cómo firmo los ficheros?',
        answer: (
          <Text>
            Con{' '}
            <External href="https://firmaelectronica.gob.es/Home/Descargas.html">
              AutoFirma
            </External>
            , la aplicación gratuita de firma de la Administración, y tu DNI electrónico o tu
            certificado digital. Si ya firmas PDF con otro programa y tu certificado, también te
            sirve. Adjunta siempre el fichero firmado, no el original.
          </Text>
        ),
      },
      {
        id: 'que-firmo',
        question: '¿Qué ficheros tengo que firmar?',
        answer: (
          <List spacing={4}>
            <List.Item>Solicitud PCI: el PDF único, completo.</List.Item>
            <List.Item>
              Formalización del contrato: solo los marcados «Firmar con AutoFirma». La declaración
              jurada va sin firmar y los documentos originales, tal cual.
            </List.Item>
          </List>
        ),
      },
      {
        id: 'donde-presento',
        question: '¿Dónde lo presento?',
        answer: (
          <Text>
            En el Registro Electrónico General de la Administración (REC),{' '}
            <External href={REDSARA.url}>rec.redsara.es</External>, identificándote con tu DNI
            electrónico o tu certificado. En el paso «Presentar» de cada trámite tienes una guía
            paso a paso con el organismo destinatario, el asunto y los textos para copiar.
          </Text>
        ),
      },
      {
        id: 'organismo',
        question: '¿A qué organismo va dirigido?',
        answer: (
          <List spacing={4}>
            <List.Item>
              Solicitud PCI: {pci.organism} (código {pci.organismCode}).
            </List.Item>
            <List.Item>
              Formalización del contrato: {contract.organism} (código {contract.organismCode}).
            </List.Item>
          </List>
        ),
      },
      {
        id: 'limites',
        question: '¿Cuánto puedo adjuntar?',
        answer: (
          <Text>
            RedSara admite {formatMegabytes(REDSARA.maxFileBytes)} por fichero,{' '}
            {formatMegabytes(REDSARA.maxTotalBytes)} en total y {REDSARA.maxFiles} ficheros como
            mucho por registro. DocUNEx prepara los ficheros dentro de esos límites y te avisa si no
            caben.
          </Text>
        ),
      },
      {
        id: 'despues',
        question: '¿Qué hago después de registrarlo?',
        answer: (
          <Text>
            Guarda el justificante que da RedSara y anota en DocUNEx el número de registro: el
            trámite pasa a registrado y queda guardado tal como lo presentaste.
          </Text>
        ),
      },
      {
        id: 'calendario',
        question: '¿Puedo añadir el plazo a mi calendario?',
        answer: (
          <Text>
            Sí. Junto al plazo del trámite, pulsa el icono del calendario: se descarga un fichero
            que abre tu calendario (Outlook, Google Calendar, el del móvil…) con avisos tres días y
            un día antes.
          </Text>
        ),
      },
    ],
  },
  {
    id: 'privacidad',
    title: 'Privacidad',
    items: [
      {
        id: 'quien-ve',
        question: '¿Quién ve mis datos y documentos?',
        answer: (
          <Text>
            Solo tú: todo lo que subes y escribes está ligado a tu cuenta. Para leer tus documentos,
            DocUNEx no los envía a servicios externos.
          </Text>
        ),
      },
      {
        id: 'exportar-borrar',
        question: '¿Puedo descargar o borrar mis datos?',
        answer: (
          <Text>
            Sí, en <Internal to="/cuenta">Cuenta</Internal>: puedes descargar una copia de tus datos
            o eliminar tu cuenta con todo lo que contiene.
          </Text>
        ),
      },
      {
        id: 'algo-no-funciona',
        question: '¿Qué se envía con «¿Algo no funciona?»?',
        answer: (
          <Text>
            Tu mensaje, la página en la que estabas, la versión de DocUNEx y el navegador que usas.
            Tu correo, solo si marcas que te podemos escribir.
          </Text>
        ),
      },
    ],
  },
];

/** Sección de la ayuda que corresponde a un paso del asistente de un trámite. */
export function helpSectionForStep(kind: ProcedureKind, step: StepKey): HelpSectionId {
  if (step === 'submit') return 'firmar-registrar';
  return kind === 'pci_application' ? 'solicitud-pci' : 'contrato';
}
