import { Navigate, useParams } from 'react-router';

/** Redirige las direcciones antiguas de una solicitud (`/solicitudes/:id`) a su trámite. */
export function LegacyRedirect({ suffix = '' }: { suffix?: string }) {
  const { id } = useParams();
  return <Navigate to={`/tramites/${id}${suffix}`} replace />;
}
