# DocUNEx

Herramienta para preparar la documentación de los trámites del personal investigador con la
Universidad de Extremadura: la solicitud de plazas de Personal Científico e Investigador (PCI) y,
si te proponen para una, la documentación para formalizar el contrato.

## Qué hace

- **Perfil:** tus datos personales, familiares, de la Seguridad Social, bancarios y fiscales
  (Modelo 145) se escriben una vez y rellenan los impresos de todos los trámites.
- **Plazas:** guarda las plazas a las que te presentas (código, título, área, departamento,
  centro y fecha de resolución). Con «Buscar en la UEx» se listan las plazas publicadas en la
  [página de convocatorias PCI](https://rrhhinvestigacion.unex.es/funciones/concursos/convocatorias-pci/),
  filtradas por el departamento de tu perfil, y se añaden con un clic. La aplicación muestra en qué
  fase está cada una (Convocatoria, Acta 1 o Acta 2) y la actualiza al volver a consultar la web.
- **Documentos:** sube tu DNI, los justificantes y los demás documentos una sola vez. Se
  normalizan a PDF y se reutilizan en todos los trámites. Se reconocen los documentos con firma
  electrónica incrustada (originales electrónicos y copias auténticas). DocUNEx lee cada documento
  (con OCR, sin conexión, si es una foto o un escaneo) y propone su tipo, un nombre y la fecha de
  expedición; nunca los cambia solo: tú aceptas o descartas la propuesta. También avisa de las
  versiones sustituidas (otra descarga de la vida laboral, un DNI más reciente), de documentos
  cuyo DNI o nº de la Seguridad Social no coinciden con los del perfil y de documentos de
  identidad caducados o a punto de caducar. Varias fotos o páginas (el anverso y el reverso del
  DNI, el libro de familia) se pueden unir en un solo documento, y en el móvil se pueden hacer las
  fotos directamente con la cámara.
- **Méritos:** mantiene un catálogo de méritos del CV, cada uno con sus justificantes. Se pueden
  importar desde el CVN de la FECYT: DocUNEx propone los méritos que encuentra, marca los que ya
  tienes y los que les falta algún dato, y tú eliges cuáles añadir.
- **Puntuación:** clasifica los méritos por los apartados del baremo de PCI (anexo I de la
  normativa de contratación de la UEx, DOE nº 143 de 27/07/2021) y estima la puntuación ponderada
  como un intervalo: lo que suma seguro (idiomas, otros másteres y titulaciones) y el máximo si la
  comisión lo valora todo. Se ve en Méritos y, con los méritos elegidos, en cada solicitud.
- **Trámites:** cada plaza puede tener sus trámites, con un asistente de pocos pasos (una decisión
  por pantalla) que termina siempre igual: «Revisar», con lo que falta y su arreglo en el sitio, y
  «Presentar», que genera los ficheros y guía para presentarlos en el registro electrónico
  (rec.redsara.es) con los datos listos para copiar y la anotación del número de registro. Los
  documentos de cada trámite se proponen entre los que ya tienes y los aceptas con un clic. Una vez
  registrado, el trámite queda bloqueado y se conserva lo presentado. El plazo se puede añadir al
  calendario y una solicitud se puede reutilizar para otra convocatoria.
  - **Solicitud de plaza PCI:** plaza, fecha y textos de RedSara; documentos que exige la
    convocatoria; méritos y su orden, con la puntuación estimada. Genera un único PDF con el
    Anexo III, el CV, la hoja índice, separadores y justificantes numerados (`DOC_nn`). Si pasa
    de 10 MB (el límite de RedSara por fichero), se recomprimen las imágenes de los documentos más
    pesados.
  - **Formalización del contrato:** según las
    [instrucciones del Servicio de Gestión de RRHH de la Investigación](https://rrhhinvestigacion.unex.es/funciones/contratacion-incorporacion-pci-t-a/contratacion-incorporacion-p-i/contratacion-de-p-c-i-2/).
    Calcula el plazo (10 días hábiles desde el acta) y pide los documentos según tu situación
    (nacionalidad, tipo de contrato, título de la UEx o no, familia, compatibilidad…). Rellena la
    solicitud de formalización, la autorización para consultar los títulos de la UEx, la
    declaración jurada de incompatibilidades (sin fecha ni firma, como piden), el impreso de datos
    administrativos y económicos y el Modelo 145, con vista previa. Genera los ficheros para
    RedSara: la solicitud con los impresos y las copias (para firmar con AutoFirma), la
    declaración jurada aparte y los documentos electrónicos originales intactos, para que su firma
    siga siendo verificable.
- **Cuentas:** cualquiera con un correo de la UEx (`@unex.es` o `@alumnos.unex.es`, configurable)
  puede crear su cuenta y recuperar la contraseña por correo. Opcionalmente, inicio de sesión
  único con OpenID Connect. Desde «Tu cuenta» se cambia la contraseña, se descargan todos los
  datos y se elimina la cuenta; el aviso de privacidad está en `/privacidad`.
- **Ayuda:** preguntas frecuentes en `/ayuda`, ayuda de cada paso del asistente y «¿Algo no
  funciona?» para escribir al equipo de soporte.

## Requisitos

- Node.js 24 (≥ 24.11) y pnpm 12
- PostgreSQL 18. Lo más cómodo es el `docker-compose.yml` incluido.

## Puesta en marcha

```bash
pnpm install
cp apps/api/.env.example apps/api/.env   # y cambia JWT_SECRET
pnpm db:up                               # PostgreSQL en localhost:5432 (bases docunex y docunex_test)
pnpm user:create                         # crea tu usuario (pide correo y contraseña)
pnpm dev                                 # API en :3000 y web en http://localhost:5173
```

`pnpm user:create` también sirve para cambiar la contraseña de un usuario existente. En desarrollo,
sin `SMTP_URL`, los correos de las cuentas (confirmación, recuperación) se escriben en la consola de
la API con su enlace.

Para instalarlo en un servidor (Docker, procesos `api` y `worker`, cifrado de los ficheros, copias
de seguridad) consulta [docs/despliegue.md](docs/despliegue.md).

## Scripts

| Script | Qué hace |
|--------|----------|
| `pnpm dev` | Compila `packages/shared` y `packages/templates` y arranca en modo desarrollo la API, la web y el *watch* de ambos paquetes |
| `pnpm build` | Compila todos los paquetes |
| `pnpm test` | Pruebas unitarias |
| `pnpm test:e2e` | Pruebas e2e de la API (necesitan `pnpm db:up`; usan la base `docunex_test`) |
| `pnpm typecheck` | Comprobación de tipos |
| `pnpm lint` / `pnpm format` | oxlint / Prettier |
| `pnpm templates:preview` | Genera en `packages/templates/preview/` los PDF de ejemplo de las plantillas |
| `pnpm db:up` / `pnpm db:down` | Arranca / para PostgreSQL |
| `pnpm user:create` | Crea un usuario o cambia su contraseña |
| `pnpm feedback:list` | Lista los mensajes de «¿Algo no funciona?» |
| `pnpm storage:encrypt` | Cifra los ficheros guardados antes de activar el cifrado (y tras rotar la clave) |
| `pnpm backup` / `pnpm restore` | Copia de seguridad de la base de datos y los ficheros / restaurarla |

## Estructura

```
apps/api          API NestJS + TypeORM + pg-boss
apps/web          SPA React + Vite + Mantine
packages/shared   esquemas Zod, tipos de trámite y reglas compartidos entre API y web
packages/templates plantillas PDF: Anexo III, CV, hoja índice y separadores, e impresos de la
                  contratación (réplicas con @react-pdf/renderer y relleno de los PDF oficiales
                  del impreso nº 11 y del Modelo 145 con pdf-lib)
```

## Licencia

Copyright (C) 2026 quercus-uex

Este programa es software libre: puedes redistribuirlo y modificarlo bajo los términos de la
GNU General Public License publicada por la Free Software Foundation, versión 3 o posterior.

Se distribuye sin garantía alguna. Consulta el fichero `LICENSE` para más detalles.
