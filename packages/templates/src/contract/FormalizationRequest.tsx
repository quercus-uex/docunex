import { FORMALIZATION_CHECKS } from '@docunex/shared';
import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { SERIF } from '../fonts.js';
import { fullName } from '../format.js';
import { CheckParagraph, Fill, Logo, PersonalData, PlaceDate } from './common.js';
import { dots } from './text.js';
import type { FormalizationRequestModel } from './models.js';

const styles = StyleSheet.create({
  page: {
    fontFamily: SERIF,
    fontSize: 11,
    lineHeight: 1.15,
    paddingTop: 98,
    paddingLeft: 58,
    paddingRight: 61,
    paddingBottom: 70,
  },
  heading: {
    fontWeight: 'bold',
    fontSize: 13,
    letterSpacing: 3.5,
    textAlign: 'center',
  },
  paragraph: { fontSize: 11, lineHeight: 1.25, textAlign: 'justify', textIndent: 35 },
  checks: { fontSize: 9.5, lineHeight: 1.15, marginTop: 9, gap: 2 },
  others: { fontSize: 9.5, lineHeight: 1.2, marginTop: 8 },
  otherDocument: { fontWeight: 'bold', paddingLeft: 12 },
  signature: { marginTop: 4, paddingLeft: 108, fontSize: 11 },
  footer: {
    position: 'absolute',
    bottom: 26,
    left: 58,
    right: 61,
    fontWeight: 'bold',
    fontSize: 10,
    textAlign: 'center',
    gap: 10,
  },
});

/** Réplica de la solicitud de formalización del contrato de la Sección de Gestión de RR. HH. de la Investigación. */
export function FormalizationRequest({ model }: { model: FormalizationRequestModel }) {
  const { applicant, position } = model;
  const checked = new Set<string>(model.checked);
  // Con muchos "otros documentos" se aprieta el listado para que todo quepa en una página.
  const compact = model.otherDocuments.length > 3;

  return (
    <Document
      title="Solicitud de formalización del contrato"
      author={fullName(applicant) || undefined}
      language="es"
    >
      <Page size="A4" style={styles.page}>
        <Logo />
        <PersonalData applicant={applicant} />

        <Text style={[styles.heading, { marginTop: compact ? 12 : 18, marginBottom: 10 }]}>
          EXPONE:
        </Text>
        <Text style={styles.paragraph}>
          Que ha sido propuesto/a para la contratación en la plaza de categoría{' '}
          <Fill value={position.category} blank={12} suffix="," /> en el Área de Conocimiento{' '}
          <Fill value={position.area} blank={13} suffix="," /> adscrita al Departamento{' '}
          <Fill value={position.department} blank={13} suffix="," /> en el Centro{' '}
          <Fill value={position.center} blank={15} suffix="," /> correspondiente a la clave nº{' '}
          <Fill value={position.code} blank={6} />
        </Text>

        <Text style={[styles.paragraph, { marginTop: compact ? 8 : 12 }]}>Y por ello,</Text>
        <Text style={[styles.heading, { marginBottom: 8 }]}>SOLICITA:</Text>
        <Text style={styles.paragraph}>
          A efectos de la formalización del contrato, admitan los documentos que a continuación se
          adjuntan y relacionan (<Text style={{ fontWeight: 'bold' }}>márquese lo que proceda</Text>
          ):
        </Text>

        <View style={[styles.checks, compact ? { gap: 1, fontSize: 9.5, lineHeight: 1.1 } : {}]}>
          {FORMALIZATION_CHECKS.map((check) => (
            <CheckParagraph key={check.id} checked={checked.has(check.id)}>
              {check.text}
            </CheckParagraph>
          ))}
        </View>

        <View style={styles.others}>
          <CheckParagraph checked={model.otherDocuments.length > 0}>
            Otros documentos (detallar): {model.otherDocuments.length === 0 && dots(30)}
          </CheckParagraph>
          {model.otherDocuments.length === 0 ? (
            <Text>{dots(42)}</Text>
          ) : (
            model.otherDocuments.map((name, index) => (
              <Text key={index} style={styles.otherDocument}>
                – {name}
              </Text>
            ))
          )}
        </View>

        <View style={[styles.signature, { marginTop: compact ? 4 : 6 }]} wrap={false}>
          <PlaceDate place={model.place} date={model.date} />
          <Text>Firma:</Text>
        </View>

        <View style={styles.footer} fixed>
          <Text style={{ letterSpacing: 1.2 }}>
            SECCIÓN DE GESTIÓN DE RECURSOS HUMANOS DE LA INVESTIGACIÓN
          </Text>
          <Text>UNIVERSIDAD DE EXTREMADURA (Badajoz/Cáceres).</Text>
        </View>
      </Page>
    </Document>
  );
}
