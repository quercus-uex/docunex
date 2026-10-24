import { createBrowserRouter, Navigate } from 'react-router';
import { RequireAuth } from './auth/RequireAuth';
import { DocumentsPage } from './documents/DocumentsPage';
import { HelpPage } from './help/HelpPage';
import { AppLayout } from './layout/AppLayout';
import { HomePage } from './pages/HomePage';
import { LegacyRedirect } from './pages/LegacyRedirect';
import { MeritEditPage } from './merits/MeritEditPage';
import { MeritsPage } from './merits/MeritsPage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PositionsPage } from './positions/PositionsPage';
import { ProcedurePage } from './procedures/ProcedurePage';
import { ProceduresPage } from './procedures/ProceduresPage';
import { ProfilePage } from './profile/ProfilePage';

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <HomePage /> },
      { path: 'perfil', element: <ProfilePage /> },
      { path: 'documentos', element: <DocumentsPage /> },
      { path: 'meritos', element: <MeritsPage /> },
      { path: 'meritos/nuevo', element: <MeritEditPage /> },
      { path: 'meritos/:id', element: <MeritEditPage /> },
      { path: 'plazas', element: <PositionsPage /> },
      { path: 'tramites', element: <ProceduresPage /> },
      { path: 'tramites/:id', element: <ProcedurePage /> },
      { path: 'tramites/:id/registro', element: <ProcedurePage registry /> },
      { path: 'ayuda', element: <HelpPage /> },
      // Direcciones antiguas, de cuando solo había solicitudes.
      { path: 'solicitudes', element: <Navigate to="/tramites" replace /> },
      { path: 'solicitudes/:id', element: <LegacyRedirect /> },
      { path: 'solicitudes/:id/registro', element: <LegacyRedirect suffix="/registro" /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
