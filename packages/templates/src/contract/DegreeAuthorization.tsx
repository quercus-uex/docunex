import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { SERIF } from '../fonts.js';
import { fullName } from '../format.js';
import { Logo, PersonalData, PlaceDate } from './common.js';
import type { DegreeAuthorizationModel } from './models.js';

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
  heading: { fontWeight: 'bold', fontSize: 14, textAlign: 'center', marginTop: 40 },
  paragraph: { fontSize: 11, lineHeight: 1.2, textAlign: 'justify', textIndent: 35, marginTop: 12 },
  signature: { marginTop: 48, paddingLeft: 108 },
  footer: {
    position: 'absolute',
    bottom: 96,
    left: 58,
    right: 61,
    fontWeight: 'bold',
    fontSize: 8.5,
    textAlign: 'center',
  },
});

/** Réplica de la autorización para el acceso y consulta de los títulos académicos de la UEx. */
export function DegreeAuthorization({ model }: { model: DegreeAuthorizationModel }) {
  return (
    <Document
      title="Autorización para el acceso y consulta de títulos académicos de la UEx"
      author={fullName(model.applicant) || undefined}
      language="es"
    >
      <Page size="A4" style={styles.page}>
        <Logo />
        <PersonalData applicant={model.applicant} />

        <Text style={styles.heading}>AUTORIZA:</Text>
        <Text style={styles.paragraph}>
          Al Servicio de Gestión de Recursos Humanos de la Investigación, al acceso y consulta de
          las titulaciones académicas obtenidas en la Universidad de Extremadura en el
          correspondiente Servicio o unidad administrativa, para que dichas titulaciones sean
          incorporadas al expediente personal del Servicio de Gestión de Recursos Humanos de la
          Investigación, conforme a lo establecido en el artículo 28.2 de la Ley 39/2015, de 1 de
          octubre, del Procedimiento Administrativo Común de las Administraciones Públicas.
        </Text>

        <View style={styles.signature} wrap={false}>
          <PlaceDate place={model.place} date={model.date} />
          <Text>Firma:</Text>
        </View>

        <View style={styles.footer} fixed>
          <Text style={{ letterSpacing: 0.6 }}>
            JEFA DEL SERVICIO DE RECURSOS HUMANOS DE LA INVESTIGACIÓN
          </Text>
          <Text>UNIVERSIDAD DE EXTREMADURA (Badajoz/Cáceres).</Text>
        </View>
      </Page>
    </Document>
  );
}
