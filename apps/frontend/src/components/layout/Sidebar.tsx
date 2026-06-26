import { NavLink } from "react-router-dom";
import { LayoutDashboard, Video, LogOut, Shield, Bell } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { disconnectWebSocket } from "@/hooks/useWebSocket";

interface NavItem {
  to: string;
  icon: React.ReactNode;
  label: string;
}

const navItems: NavItem[] = [
  {
    to: "/dashboard",
    icon: <LayoutDashboard className="h-5 w-5" />,
    label: "Dashboard",
  },
  {
    to: "/cameras",
    icon: <Video className="h-5 w-5" />,
    label: "Cameras",
  },
  {
    to: "/alerts",
    icon: <Bell className="h-5 w-5" />,
    label: "Alerts",
  },
];

interface SidebarProps {
  collapsed?: boolean;
}

export function Sidebar({ collapsed = false }: SidebarProps) {
  const clearAuth = useAuthStore((s) => s.clearAuth);

  function handleLogout() {
    disconnectWebSocket();
    clearAuth();
  }

  return (
    <aside
      className={cn(
        "flex flex-col h-full bg-surface border-r border-border transition-all duration-300",
        collapsed ? "w-16" : "w-60"
      )}
    >
      {/* Logo */}
      <div
        className={cn(
          "flex items-center gap-3 px-4 py-5 border-b border-border",
          collapsed && "justify-center px-0"
        )}
      >
        <div className="shrink-0 h-8 w-8 rounded-lg bg-primary flex items-center justify-center shadow-glow">
          <Shield className="h-4 w-4 text-white" />
        </div>
        {!collapsed && (
          <div>
            <span className="text-base font-bold text-text-primary tracking-tight">
              Skylark
            </span>
            <p className="text-[10px] text-text-muted leading-none mt-0.5">
              Surveillance Platform
            </p>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 flex flex-col gap-1 p-2 pt-3">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-all duration-150",
                "hover:bg-card hover:text-text-primary",
                isActive
                  ? "bg-primary/10 text-primary border border-primary/20"
                  : "text-text-muted",
                collapsed && "justify-center px-0 w-10 h-10 mx-auto"
              )
            }
            title={collapsed ? item.label : undefined}
          >
            {item.icon}
            {!collapsed && <span>{item.label}</span>}
          </NavLink>
        ))}
      </nav>

      {/* Logout */}
      <div className="p-2 border-t border-border">
        <button
          onClick={handleLogout}
          className={cn(
            "flex items-center gap-3 w-full rounded-md px-3 py-2.5 text-sm font-medium",
            "text-text-muted hover:bg-card hover:text-alert transition-all duration-150",
            collapsed && "justify-center px-0 w-10 h-10 mx-auto"
          )}
          title={collapsed ? "Log out" : undefined}
        >
          <LogOut className="h-5 w-5 shrink-0" />
          {!collapsed && <span>Log out</span>}
        </button>
      </div>
    </aside>
  );
}
