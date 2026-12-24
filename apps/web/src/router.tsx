import { createBrowserRouter, Navigate } from 'react-router';
import { AccountPage } from './account/AccountPage';
import { ForgotPasswordPage } from './auth/ForgotPasswordPage';
import { RegisterPage } from './auth/RegisterPage';
import { RequireAuth } from './auth/RequireAuth';
import { ResetPasswordPage } from './auth/ResetPasswordPage';
import { VerifyEmailPage } from './auth/VerifyEmailPage';
import { DocumentsPage } from './documents/DocumentsPage';
import { HelpPage } from './help/HelpPage';
import { AppLayout } from './layout/AppLayout';
import { HomePage } from './pages/HomePage';
import { LegacyRedirect } from './pages/LegacyRedirect';
import { MeritEditPage } from './merits/MeritEditPage';
import { MeritsPage } from './merits/MeritsPage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { PositionsPage } from './positions/PositionsPage';
import { ProcedurePage } from './procedures/ProcedurePage';
import { ProceduresPage } from './procedures/ProceduresPage';
import { ProfilePage } from './profile/ProfilePage';

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  // Páginas públicas de las cuentas.
  { path: '/registro', element: <RegisterPage /> },
  { path: '/recuperar', element: <ForgotPasswordPage /> },
  { path: '/restablecer', element: <ResetPasswordPage /> },
  { path: '/verificar', element: <VerifyEmailPage /> },
  { path: '/privacidad', element: <PrivacyPage /> },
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
      { path: 'cuenta', element: <AccountPage /> },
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
