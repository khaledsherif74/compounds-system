import { lazy } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { ROUTES } from '@/constants/routes';
import AuthLayout from '@/layouts/AuthLayout';
import DashboardLayout from '@/layouts/DashboardLayout';
import NotFoundPage from '@/pages/errors/NotFoundPage';
import { siteSlug } from '@/utils/siteHost';
import { APP_ROUTES } from './appRoutes';
import ProtectedRoute from './ProtectedRoute';
import PublicRoute from './PublicRoute';
import RoleRoute from './RoleRoute';

const OpenCompoundPage = lazy(() => import('@/pages/auth/OpenCompoundPage'));
const LoginPage = lazy(() => import('@/pages/auth/LoginPage'));
const JoinPage = lazy(() => import('@/pages/auth/JoinPage'));
const ResetPasswordPage = lazy(() => import('@/pages/auth/ResetPasswordPage'));

const PAGES = [
  {
    element: <AuthLayout />,
    children: [
      {
        element: <PublicRoute />,
        children: [{ path: ROUTES.LOGIN, element: <LoginPage /> }],
      },
      { path: ROUTES.RESET_PASSWORD, element: <ResetPasswordPage /> },
      { path: ROUTES.JOIN, element: <JoinPage /> },
    ],
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <DashboardLayout />,
        children: APP_ROUTES.map(({ path, permission, area, Component }) => ({
          path,
          element: (
            <RoleRoute permission={permission} area={area}>
              <Component />
            </RoleRoute>
          ),
        })),
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
];

// No compound in the link: ask for it first.
const router = siteSlug
  ? createBrowserRouter(PAGES, { basename: `/${siteSlug}` })
  : createBrowserRouter([
      { element: <AuthLayout />, children: [{ path: '*', element: <OpenCompoundPage /> }] },
    ]);

export default function AppRouter() {
  return <RouterProvider router={router} />;
}
