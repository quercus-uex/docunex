import { Image, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { Style } from '@react-pdf/types';
import type { ReactNode } from 'react';
import { LOGO_FILES } from '../files.js';
import { SANS } from '../fonts.js';
import { fullName, longDateParts } from '../format.js';
import type { ContractApplicant, SignaturePlace } from './models.js';
import { dots, identityDocument } from './text.js';

const styles = StyleSheet.create({
  logo: { position: 'absolute', top: 0, left: 7, width: 63 },
  row: { flexDirection: 'row', alignItems: 'flex-end' },
  field: {
    borderBottomWidth: 0.8,
    borderBottomStyle: 'dotted',
    paddingHorizontal: 2,
    marginBottom: -0.8,
  },
  value: { fontWeight: 'bold' },
});

/** Logotipo de la UEx de los impresos de Recursos Humanos, en la esquina superior izquierda. */
export function Logo({ style }: { style?: Style }) {
  return <Image src={LOGO_FILES.rrhh} style={style ? [styles.logo, style] : styles.logo} />;
}

/**
 * Valor dentro de un párrafo: en negrita si está, o la línea de puntos del impreso si falta. La
 * puntuación que sigue (`suffix`) va en el mismo trozo de texto: si no, react-pdf podría partir la
 * línea entre el valor y la coma, y añadiría un guion.
 */
export function Fill({
  value,
  blank = 20,
  suffix = '',
}: {
  value: string | null | undefined;
  blank?: number;
  suffix?: string;
}) {
  return value ? (
    <Text style={styles.value}>{`${value}${suffix}`}</Text>
  ) : (
    <Text>{`${dots(blank)}${suffix}`}</Text>
  );
}

/** Hueco de una línea del impreso: el valor en negrita sobre una línea de puntos. */
export function Blank({ value, style }: { value?: string | null; style?: Style }) {
  return (
    <View style={[styles.field, style ?? { flex: 1 }]}>
      <Text style={styles.value}>{value || ' '}</Text>
    </View>
  );
}

/** Línea del impreso con etiquetas y huecos: `["D/Dª", <Blank/>, ","]`. */
export function FieldLine({ children, style }: { children: ReactNode; style?: Style }) {
  return <View style={style ? [styles.row, style] : styles.row}>{children}</View>;
}

/** Cabecera de datos personales de la solicitud de formalización y de la autorización. */
export function PersonalData({ applicant }: { applicant: ContractApplicant }) {
  const comma = <Text>,</Text>;
  return (
    <View style={{ gap: 2.5 }}>
      <FieldLine>
        <Text>D/Dª </Text>
        <Blank value={fullName(applicant)} />
        {comma}
      </FieldLine>
      <FieldLine>
        <Text>con domicilio en </Text>
        <Blank value={applicant.address} />
        {comma}
      </FieldLine>
      <FieldLine>
        <Text>localidad </Text>
        <Blank value={applicant.city} style={{ flex: 1.15 }} />
        <Text>, provincia </Text>
        <Blank value={applicant.province} />
        {comma}
      </FieldLine>
      <FieldLine>
        <Text>código postal </Text>
        <Blank value={applicant.postalCode} style={{ width: 70 }} />
        <Text>, D.N.I. / N.I.E. / Pasaporte </Text>
        <Blank value={identityDocument(applicant)} />
        {comma}
      </FieldLine>
      <FieldLine>
        <Text>teléfono nº </Text>
        <Blank value={applicant.phone ?? applicant.landline} style={{ width: 95 }} />
        <Text>, correo electrónico </Text>
        <Blank value={applicant.email} />
      </FieldLine>
    </View>
  );
}

/**
 * "Cáceres, a 22 de octubre de 2026". Sin lugar o sin fecha se imprimen los huecos del impreso,
 * "Badajoz/Cáceres, a …… de ……………………. de ……….".
 */
export function PlaceDate({ place, date }: SignaturePlace) {
  const parts = longDateParts(date);
  return (
    <Text>
      {place ? <Text style={styles.value}>{place}</Text> : 'Badajoz/Cáceres'}, a{' '}
      <Fill value={parts?.day} blank={2} /> de <Fill value={parts?.month} blank={8} /> de{' '}
      <Fill value={parts?.year} blank={3} />
    </Text>
  );
}

const BOX = 8;

/** Casilla dibujada, con una X si está marcada (la X es texto: se lee al extraer el texto del PDF). */
export function CheckBox({ checked, size = BOX }: { checked: boolean; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderWidth: 0.9,
      }}
    >
      {checked && (
        <Text
          style={{
            position: 'absolute',
            top: -0.5,
            left: 0,
            right: 0,
            textAlign: 'center',
            fontFamily: SANS,
            fontWeight: 'bold',
            fontSize: size - 1,
            lineHeight: 1,
          }}
        >
          X
        </Text>
      )}
    </View>
  );
}

/**
 * Párrafo que empieza por una casilla y sigue debajo de ella al pasar de línea, como en los impresos.
 */
export function CheckParagraph({
  checked,
  children,
  style,
  boxTop = 1.5,
}: {
  checked: boolean;
  children: ReactNode;
  style?: Style;
  boxTop?: number;
}) {
  return (
    <View style={{ position: 'relative' }} wrap={false}>
      <View style={{ position: 'absolute', left: 0, top: boxTop }}>
        <CheckBox checked={checked} />
      </View>
      <Text style={[{ textIndent: BOX + 4, textAlign: 'justify' }, style ?? {}]}>{children}</Text>
    </View>
  );
}
