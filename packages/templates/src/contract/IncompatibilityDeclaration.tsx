import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { ReactNode } from 'react';
import { SERIF } from '../fonts.js';
import { formatLongDate, fullName, longDateParts } from '../format.js';
import { Blank, CheckBox, FieldLine, Fill, Logo } from './common.js';
import { dots, identityDocument } from './text.js';
import type { IncompatibilityDeclarationModel } from './models.js';

const styles = StyleSheet.create({
  page: {
    fontFamily: SERIF,
    fontSize: 11,
    lineHeight: 1.15,
    paddingTop: 112,
    paddingLeft: 52,
    paddingRight: 50,
    paddingBottom: 40,
  },
  number: { position: 'absolute', top: 36, right: 50, fontWeight: 'bold', fontSize: 14 },
  header: { gap: 3 },
  title: { fontWeight: 'bold', fontSize: 13.5, textAlign: 'center', marginTop: 12 },
  section: { fontWeight: 'bold', marginTop: 7 },
  items: { paddingLeft: 21, gap: 3, marginTop: 4 },
  option: { flexDirection: 'row', gap: 10, paddingLeft: 21, marginTop: 7 },
  optionText: { flex: 1, fontSize: 11, lineHeight: 1.35, textAlign: 'justify' },
  numbered: { flexDirection: 'row', paddingLeft: 4, marginTop: 2 },
  bullet: { flexDirection: 'row', paddingLeft: 21, marginTop: 2 },
  oath: {
    fontWeight: 'bold',
    fontStyle: 'italic',
    textAlign: 'center',
    marginVertical: 3,
    fontSize: 11,
    lineHeight: 1.3,
  },
  paragraph: { paddingLeft: 21, fontSize: 11, lineHeight: 1.3, textAlign: 'justify' },
  date: { marginTop: 22, paddingLeft: 110 },
  signature: { marginTop: 26, textAlign: 'center', fontSize: 10 },
});

/** Línea con sangría colgante: "1º.- texto…" o "· texto…". */
function Hanging({
  marker,
  width,
  children,
}: {
  marker: string;
  width: number;
  children: ReactNode;
}) {
  return (
    <View style={styles.numbered}>
      <Text style={{ width }}>{marker}</Text>
      <Text style={{ flex: 1, textAlign: 'justify', fontSize: 11, lineHeight: 1.3 }}>
        {children}
      </Text>
    </View>
  );
}

/**
 * Réplica de la declaración jurada de incompatibilidades (impreso nº 7). Se presenta sin fecha ni
 * firma: se firma en el acto de formalización del contrato, así que esos huecos quedan siempre en
 * blanco.
 */
export function IncompatibilityDeclaration({ model }: { model: IncompatibilityDeclarationModel }) {
  const { applicant, position, otherActivity } = model;
  const birth = longDateParts(applicant.birthDate);
  const issue = longDateParts(applicant.idIssueDate);

  return (
    <Document
      title="Declaración jurada (Ley 53/1984 de Incompatibilidades)"
      author={fullName(applicant) || undefined}
      language="es"
    >
      <Page size="A4" style={styles.page}>
        <Logo style={{ top: 14, left: 37, width: 57 }} />
        <Text style={styles.number}>N.º 7.-</Text>

        <View style={styles.header}>
          <FieldLine>
            <Text>D/Dª </Text>
            <Blank value={fullName(applicant)} />
          </FieldLine>
          <FieldLine>
            <Text>con Categoría/Cuerpo/Escala de </Text>
            <Blank value={position.category} />
          </FieldLine>
          <FieldLine>
            <Text>del Departamento de </Text>
            <Blank value={position.department} />
          </FieldLine>
          <FieldLine>
            <Text>la Facultad/Escuela de </Text>
            <Blank value={position.center} />
          </FieldLine>
        </View>

        <Text style={styles.title}>DECLARA BAJO JURAMENTO/PROMESA LOS SIGUIENTES EXTREMOS:</Text>

        <Text style={styles.section}>1º.- Datos Personales:</Text>
        <View style={styles.items}>
          <FieldLine>
            <Text>Domicilio </Text>
            <Blank value={applicant.address} />
          </FieldLine>
          <FieldLine>
            <Text>Localidad </Text>
            <Blank value={applicant.city} style={{ flex: 1.6 }} />
            <Text> Teléfono </Text>
            <Blank value={applicant.phone ?? applicant.landline} />
          </FieldLine>
          <FieldLine>
            <Text>Nacido en </Text>
            <Blank value={applicant.birthPlace} />
            <Text>, provincia de </Text>
            <Blank value={applicant.birthProvince} />
            <Text>, el día </Text>
            <Blank value={birth?.day} style={{ width: 40 }} />
          </FieldLine>
          <FieldLine>
            <Text>de </Text>
            <Blank value={birth?.month} style={{ width: 80 }} />
            <Text>, de </Text>
            <Blank value={birth?.year} style={{ width: 40 }} />
            <Text>, D.N.I. </Text>
            <Blank value={identityDocument(applicant)} style={{ width: 95 }} />
            <Text>, expedido en </Text>
            <Blank value={applicant.idIssuePlace} />
            <Text>,</Text>
          </FieldLine>
          <FieldLine>
            <Text>el día </Text>
            <Blank value={issue?.day} style={{ width: 40 }} />
            <Text> de </Text>
            <Blank value={issue?.month} style={{ width: 110 }} />
            <Text> de </Text>
            <Blank value={issue?.year} style={{ width: 65 }} />
            <View style={{ flex: 1 }} />
          </FieldLine>
        </View>

        <Text style={styles.section}>2º.- Datos Académicos y Profesionales:</Text>
        <View style={styles.items}>
          <FieldLine>
            <Text>En posesión del título de </Text>
            <Blank value={applicant.degree} />
            <Text>,</Text>
          </FieldLine>
          <FieldLine>
            <Text>expedido por la Universidad de </Text>
            <Blank value={applicant.degreeUniversity} />
          </FieldLine>
        </View>

        <View style={[styles.section, { flexDirection: 'row' }]}>
          <Text style={{ width: 25 }}>3º.-</Text>
          <Text style={{ flex: 1 }}>
            Declaración a efectos de la Ley 53/1984, de 26 de diciembre de Incompatibilidades del
            personal al servicio de las Administraciones Públicas:
          </Text>
        </View>
        <View style={styles.option} wrap={false}>
          <View style={{ paddingTop: 2 }}>
            <CheckBox checked={otherActivity !== null} size={10} />
          </View>
          <Text style={styles.optionText}>
            Se encuentra desempeñando otra actividad pública o privada de{' '}
            <Fill value={otherActivity?.activity} blank={12} suffix="," /> con destino en{' '}
            <Fill value={otherActivity?.destination} blank={22} suffix="," /> con autorización de
            compatibilidad concedida por{' '}
            <Fill value={otherActivity?.authorizedBy} blank={33} suffix="," /> con fecha de{' '}
            <Fill value={formatLongDate(otherActivity?.authorizationDate)} blank={15} />
          </Text>
        </View>
        <View style={styles.option} wrap={false}>
          <View style={{ paddingTop: 2 }}>
            <CheckBox checked={otherActivity === null} size={10} />
          </View>
          <View style={{ flex: 1 }}>
            <Text>
              En cumplimiento del artículo 13.1 del Real Decreto 598/85, de 30 de abril que:
            </Text>
            <Hanging marker="1º.-" width={26}>
              No viene desempeñando ningún puesto o actividad en el Sector Público delimitado en el
              artículo 1º. de la Ley 53/1984.
            </Hanging>
            <Hanging marker="2º.-" width={26}>
              Que, asimismo, no realiza actividad privada incompatible o sujeto a reconocimiento de
              compatibilidad.
            </Hanging>
            <Hanging marker="3º.-" width={26}>
              Que no percibe pensión de jubilación, retiro u orfandad, por derechos pasivos o por
              cualquier régimen de la Seguridad Social.
            </Hanging>
          </View>
        </View>

        <Text style={[styles.section, { marginLeft: -4 }]}>4º.- Declaración de:</Text>
        <View style={styles.bullet}>
          <Text style={{ width: 7 }}>·</Text>
          <Text style={{ flex: 1, textAlign: 'justify', fontSize: 11, lineHeight: 1.3 }}>
            No haber sido separado, mediante expediente disciplinario, de cualquier Administración
            Pública o Empleo Público, ni hallarse inhabilitado para el desempeño de funciones
            públicas por sentencia firme.
          </Text>
        </View>
        <View style={styles.bullet}>
          <Text style={{ width: 7 }}>·</Text>
          <Text style={{ flex: 1, textAlign: 'justify', fontSize: 11, lineHeight: 1.3 }}>
            A los efectos de toma de posesión y conforme a lo dispuesto en el Real Decreto 707/1979,
            de 5 de abril (BOE de 6), de la Presidencia de Gobierno:
          </Text>
        </View>
        <Text style={styles.oath}>
          “Juro-prometo cumplir fielmente las obligaciones del cargo con lealtad al Rey y guardar
          {'\n'}y hacer guardar la Constitución como norma fundamental del Estado”
        </Text>
        <Text style={styles.paragraph}>
          En el supuesto de producirse cualquier modificación profesional con relación a los datos
          antes expuestos, me obligo a comunicarlo a esa Universidad (Servicio de Recursos Humanos)
          en el plazo de los 15 días siguientes a la fecha en que la misma se produzca.
        </Text>

        {/* Sin fecha ni firma: lo exigen las instrucciones de la contratación. */}
        <Text style={styles.date}>
          Badajoz/Cáceres, a {dots(5)} de {dots(14)} de 20{dots(2)}
        </Text>
        <Text style={styles.signature}>(Firma)</Text>
      </Page>
    </Document>
  );
}
