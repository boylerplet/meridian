import { Building2, KeyRound, LogOut, Settings2, Users as UsersIcon } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { useAuth } from "@/context/AuthContext";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const NAV_GROUPS = [
  {
    label: "Organizations",
    items: [{ title: "Tenants", url: "/", icon: Building2 }],
  },
  {
    label: "Configuration",
    items: [{ title: "Machine Types", url: "/machine-types", icon: Settings2 }],
  },
  {
    label: "Users & Access",
    items: [{ title: "Users", url: "/users", icon: UsersIcon }],
  },
];

function initials(username: string): string {
  return username.slice(0, 2).toUpperCase();
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  async function handleLogout() {
    try {
      await logout();
    } finally {
      navigate("/login", { replace: true });
    }
  }

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="w-64 shrink-0 bg-surface-1 overflow-y-auto flex flex-col">
        <div className="p-6 flex items-center gap-3">
          <div className="h-9 w-9 rounded-2xl flex items-center justify-center text-white font-bold shrink-0" style={{ background: "#6396FF" }}>
            M
          </div>
          <span className="font-heading font-semibold text-sm text-ink-1">Internal Portal</span>
        </div>
        <nav className="flex-1 px-4 space-y-5 mt-2">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="px-4 mb-1.5 text-xs font-semibold text-ink-3 uppercase tracking-wide">{group.label}</div>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const active = location.pathname === item.url;
                  return (
                    <Link
                      key={item.url}
                      to={item.url}
                      className={`flex items-center gap-2.5 px-4 py-2.5 rounded-2xl text-sm font-semibold transition ${
                        active ? "bg-sky-500/15 text-sky-400" : "text-ink-2 hover:bg-surface-2 hover:text-ink-1"
                      }`}
                    >
                      <item.icon className="size-4" />
                      {item.title}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
        <div className="p-4">
          <DropdownMenu>
            <DropdownMenuTrigger className="flex w-full items-center gap-2.5 rounded-2xl p-2 outline-none hover:bg-surface-2">
              <Avatar className="h-7 w-7">
                <AvatarFallback className="text-xs">{user ? initials(user.username) : "?"}</AvatarFallback>
              </Avatar>
              <span className="truncate text-sm font-semibold text-ink-1">{user?.username}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="w-56">
              <DropdownMenuLabel>{user?.username}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem render={<Link to="/account" />}>
                <KeyRound />
                Change password
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleLogout}>
                <LogOut />
                Log out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>
      <main className="flex-1 overflow-y-auto">
        <div className="p-8">{children}</div>
      </main>
    </div>
  );
}
