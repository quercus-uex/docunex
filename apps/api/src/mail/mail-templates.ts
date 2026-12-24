import type { MailMessage } from './mail.service.js';

type Template = Omit<MailMessage, 'to'>;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Correo sencillo: párrafos y, como mucho, un enlace destacado. Sin imágenes ni estilos externos,
 * para que se lea igual en cualquier cliente.
 */
function compose(
  subject: string,
  paragraphs: string[],
  action?: { label: string; url: string },
  footer?: string,
): Template {
  const text = [
    ...paragraphs,
    ...(action ? [`${action.label}: ${action.url}`] : []),
    ...(footer ? [footer] : []),
    '— DocUNEx',
  ].join('\n\n');
  const html = [
    '<div style="font-family:sans-serif;font-size:16px;line-height:1.5;color:#1a1b1e;max-width:560px">',
    ...paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`),
    ...(action
      ? [
          `<p><a href="${escapeHtml(action.url)}" style="display:inline-block;padding:10px 18px;background:#1c64b4;color:#fff;border-radius:6px;text-decoration:none">${escapeHtml(action.label)}</a></p>`,
          `<p style="font-size:13px;color:#666">Si el botón no funciona, copia esta dirección en el navegador:<br>${escapeHtml(action.url)}</p>`,
        ]
      : []),
    ...(footer ? [`<p style="font-size:13px;color:#666">${escapeHtml(footer)}</p>`] : []),
    '<p style="font-size:13px;color:#666">— DocUNEx</p>',
    '</div>',
  ].join('\n');
  return { subject, text, html };
}

const NOT_YOU = 'Si no has sido tú, puedes ignorar este correo.';

export function verifyEmailMail(url: string): Template {
  return compose(
    'Confirma tu correo en DocUNEx',
    [
      'Hola:',
      'Para terminar de crear tu cuenta en DocUNEx, confirma tu correo. Te pediremos la contraseña que elegiste al registrarte. El enlace vale 24 horas.',
    ],
    { label: 'Confirmar el correo', url },
    NOT_YOU,
  );
}

/** A quien intenta registrarse con un correo que ya tiene cuenta. */
export function alreadyRegisteredMail(loginUrl: string, recoverUrl: string): Template {
  return compose(
    'Ya tienes cuenta en DocUNEx',
    [
      'Hola:',
      'Alguien (seguramente tú) ha intentado crear una cuenta en DocUNEx con este correo, pero ya tienes una.',
      `Puedes entrar en ${loginUrl}. Si no recuerdas la contraseña, crea otra nueva:`,
    ],
    { label: 'Recuperar la contraseña', url: recoverUrl },
    NOT_YOU,
  );
}

/**
 * A quien intenta registrarse con un correo cuya cuenta aún está sin confirmar. No se cambia la
 * contraseña pendiente (la pudo poner otra persona): se ofrece elegir una nueva con el enlace, que
 * además confirma el correo.
 */
export function pendingAccountMail(resetUrl: string, loginUrl: string): Template {
  return compose(
    'Ya se empezó a crear una cuenta con tu correo en DocUNEx',
    [
      'Hola:',
      'Alguien (quizá tú) ya había empezado a crear una cuenta en DocUNEx con este correo, pero aún no se ha confirmado. No hemos cambiado nada.',
      `Si fuiste tú y recuerdas la contraseña que elegiste entonces, entra en ${loginUrl} y pide otro enlace de confirmación.`,
      'Si no la recuerdas, o no fuiste tú, elige una contraseña nueva con este enlace: confirma tu correo y la cuenta queda solo con la contraseña que elijas. Vale una hora.',
    ],
    { label: 'Elegir una contraseña', url: resetUrl },
    'Si no quieres una cuenta en DocUNEx, puedes ignorar este correo: sin confirmar, nadie puede usarla.',
  );
}

export function resetPasswordMail(url: string): Template {
  return compose(
    'Recupera tu contraseña de DocUNEx',
    ['Hola:', 'Para elegir una contraseña nueva, abre este enlace. Vale una hora y un solo uso.'],
    { label: 'Elegir una contraseña nueva', url },
    `${NOT_YOU} Tu contraseña actual sigue funcionando.`,
  );
}

export function passwordChangedMail(recoverUrl: string): Template {
  return compose(
    'Tu contraseña de DocUNEx ha cambiado',
    [
      'Hola:',
      'La contraseña de tu cuenta de DocUNEx acaba de cambiar y se han cerrado las demás sesiones abiertas.',
      'Si no has sido tú, elige otra contraseña cuanto antes:',
    ],
    { label: 'Recuperar la contraseña', url: recoverUrl },
  );
}

export function accountDeletedMail(): Template {
  return compose('Tu cuenta de DocUNEx se ha eliminado', [
    'Hola:',
    'Tu cuenta de DocUNEx y todos sus datos y documentos se han eliminado, como pediste.',
    'Gracias por usar DocUNEx.',
  ]);
}

/** Aviso al equipo de soporte de un mensaje de "¿Algo no funciona?". */
export function feedbackMail(feedback: {
  id: string;
  message: string;
  route: string | null;
  replyTo: string | null;
}): Template {
  return compose(
    `Mensaje de soporte: ${feedback.message.slice(0, 60).replace(/\s+/g, ' ')}`,
    [
      feedback.message,
      `Página: ${feedback.route ?? 'desconocida'}`,
      feedback.replyTo
        ? `Se puede responder a ${feedback.replyTo}.`
        : 'No ha pedido que le escriban; los detalles están en pnpm feedback:list.',
    ],
    undefined,
    `Referencia: ${feedback.id}`,
  );
}
