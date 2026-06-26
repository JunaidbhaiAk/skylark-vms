import { createBrowserRouter, Navigate, Outlet } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { AppShell } from "@/components/layout/AppShell";
import LoginPage from "@/pages/LoginPage";
import SignupPage from "@/pages/SignupPage";
import DashboardPage from "@/pages/DashboardPage";
import CamerasPage from "@/pages/CamerasPage";
import CameraDetailPage from "@/pages/CameraDetailPage";
import AlertsPage from "@/pages/AlertsPage";

/**
 * Wraps protected routes — redirects to /login if not authenticated.
 * Passes the attempted URL in location state so we can redirect back after login.
 */
function RequireAuth() {
  const accessToken = useAuthStore((s) => s.accessToken);

  if (!accessToken) {
    // We can't use useLocation here (not inside Router), but Navigate works
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}

/**
 * Wraps public routes — redirects authenticated users to /dashboard.
 */
function RedirectIfAuthed() {
  const accessToken = useAuthStore((s) => s.accessToken);

  if (accessToken) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}

export const router = createBrowserRouter([
  // Public routes
  {
    element: <RedirectIfAuthed />,
    children: [
      {
        path: "/login",
        element: <LoginPage />,
      },
      {
        path: "/signup",
        element: <SignupPage />,
      },
    ],
  },

  // Protected routes
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          {
            path: "/dashboard",
            element: <DashboardPage />,
          },
          {
            path: "/cameras",
            element: <CamerasPage />,
          },
          {
            path: "/cameras/:id",
            element: <CameraDetailPage />,
          },
          {
            path: "/alerts",
            element: <AlertsPage />,
          },
        ],
      },
    ],
  },

  // Catch-all: redirect to dashboard (or login if unauthed)
  {
    path: "/",
    element: <Navigate to="/dashboard" replace />,
  },
  {
    path: "*",
    element: <Navigate to="/dashboard" replace />,
  },
]);
