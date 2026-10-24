/**
 * Secuencias de escape ANSI: CSI (`ESC [ … letra`), OSC (`ESC ] … BEL` o `ESC ] … ESC \`, p. ej.
 * títulos de ventana o enlaces) y las demás (`ESC c`, que reinicia la terminal, `ESC ( B`…).
 */
const ANSI_ESCAPES =
  // oxlint-disable-next-line no-control-regex -- se buscan justo los caracteres de control.
  /\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001b]*(?:\u0007|\u001b\\)?|[ -/]*[0-~])/g;

/**
 * Controles C0 (salvo salto de línea y tabulador), DEL, C1 y los de dirección del texto de Unicode,
 * que pueden reordenar lo que se ve en la terminal.
 */
// oxlint-disable-next-line no-control-regex -- se buscan justo los caracteres de control.
const CONTROLS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

/**
 * Texto escrito por un usuario listo para mostrarlo en una terminal: sin secuencias de escape ni
 * caracteres de control que podrían borrar líneas, cambiar colores, el título de la ventana o
 * engañar a quien lo lee. Con `singleLine`, los saltos de línea y tabuladores pasan a espacios.
 */
export function terminalSafe(text: string, { singleLine = false } = {}): string {
  const clean = text.replace(ANSI_ESCAPES, '').replace(CONTROLS, '');
  return singleLine ? clean.replace(/[\n\t]/g, ' ') : clean;
}
