import { hasPermission } from "@pm/contracts";
import type { Permission, User } from "@pm/contracts";
import { LayoutDashboard, MapPin, Route as RouteIcon, UsersRound } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { Link, Navigate, NavLink, Route, Routes, useLocation } from "react-router";
import { errorMessage } from "./api";
import { Notice } from "./components/controls";
import { Icon } from "./components/icon";
import { AccountControl, Brand, Main, PageHeading, SkipLink } from "./components/layout";
import { ResourceState } from "./components/resource-state";
import { AccountsPage, EditAccountPage, NewAccountPage } from "./pages/accounts";
import { RouteDetailsPage } from "./pages/routes/details-page";
import { EditRoutePage } from "./pages/routes/edit-page";
import { RoutesPage } from "./pages/routes/list-page";
import { NewRoutePage } from "./pages/routes/new-page";
import { FollowUpsPage } from "./pages/follow-ups";
import { SignInPage } from "./pages/sign-in";
import { StationDetailsPage } from "./pages/stations/details-page";
import { StationsPage } from "./pages/stations/list-page";
import { NewStationPage } from "./pages/stations/new-page";
import { useSession } from "./session";

const sections = [
  { to: "/stations", label: "Lift stations", icon: MapPin, description: "View the station directory used by the field team.", permission: "stations:read" },
  { to: "/stations/new", label: "Add lift station", icon: MapPin, description: "Add a site to the field maintenance directory.", permission: "stations:write", alternateFor: "stations:read" },
  { to: "/routes", label: "Routes", icon: RouteIcon, description: "See daily assignments and track inspection progress.", permission: "routes:read", alsoRequires: "stations:read" },
  { to: "/routes/new", label: "Create route", icon: RouteIcon, description: "Assign a route to a field technician.", permission: "routes:manage", alternateFor: "routes:read", alsoRequires: "stations:read" },
  { to: "/accounts", label: "Accounts", icon: UsersRound, description: "Create accounts, assign roles, and manage individual permissions.", permission: "accounts:manage" },
] as const;

function availableSections(user: User) {
  return sections.filter((section) => hasPermission(user, section.permission)
    && (!("alsoRequires" in section) || hasPermission(user, section.alsoRequires))
    && (!("alternateFor" in section) || !hasPermission(user, section.alternateFor)));
}

export function App() {
  const { session, refresh } = useSession();
  const location = useLocation();

  if (session.status === "loading" || session.status === "unavailable") {
    return (
      <>
        <SkipLink />
        <Main className="connection-page">
          <PageHeading title="Lift Stations PM Admin" />
          {session.status === "loading"
            ? <ResourceState loading="Checking your session…" retry={() => void refresh()} />
            : <ResourceState error={session.message} retry={() => void refresh()} />}
        </Main>
      </>
    );
  }

  return (
    <>
      <SkipLink />
      <Routes>
        <Route path="/sign-in" element={<SignInPage />} />
        <Route path="*" element={session.status === "active"
          ? <AdminPortal user={session.user} />
          : <Navigate replace to="/sign-in" state={{ from: location.pathname + location.search }} />} />
      </Routes>
    </>
  );
}

function AdminPortal({ user }: { user: User }) {
  const { signOut } = useSession();
  const [signingOut, setSigningOut] = useState(false);
  const [problem, setProblem] = useState("");

  async function handleSignOut() {
    setSigningOut(true);
    setProblem("");
    try {
      await signOut();
    } catch (error) {
      setProblem(errorMessage(error));
      setSigningOut(false);
    }
  }

  return (
    <div className="workspace">
      <header className="workspace-header">
        <div className="workspace-bar">
          <Link className="workspace-brand" to="/">
            <Brand />
          </Link>
          <nav className="workspace-nav" aria-label="Administration">
            <ul>
              <li><NavLink to="/" end><Icon glyph={LayoutDashboard} size={16} />Overview</NavLink></li>
              {availableSections(user).map(({ to, label, icon }) => (
                <li key={to}><NavLink to={to}><Icon glyph={icon} size={16} />{label}</NavLink></li>
              ))}
            </ul>
          </nav>
          <AccountControl user={user} signingOut={signingOut} onSignOut={() => void handleSignOut()} />
        </div>
      </header>
      <Main className="workspace-main">
        <div className="workspace-content">
          <Notice kind="error">{problem}</Notice>
          <Routes>
            <Route index element={<Overview user={user} />} />
            <Route path="accounts" element={
              <RequirePermission user={user} permission="accounts:manage"><AccountsPage user={user} /></RequirePermission>
            } />
            <Route path="accounts/new" element={
              <RequirePermission user={user} permission="accounts:manage"><NewAccountPage user={user} /></RequirePermission>
            } />
            <Route path="accounts/:id" element={
              <RequirePermission user={user} permission="accounts:manage"><EditAccountPage user={user} /></RequirePermission>
            } />
            <Route path="stations" element={
              <RequirePermission user={user} permission="stations:read"><StationsPage user={user} /></RequirePermission>
            } />
            <Route path="stations/new" element={
              <RequirePermission user={user} permission="stations:write"><NewStationPage user={user} /></RequirePermission>
            } />
            <Route path="stations/:id" element={
              <RequirePermission user={user} permission="stations:read"><StationDetailsPage user={user} /></RequirePermission>
            } />
            <Route path="routes" element={
              <RequirePermission user={user} permission="routes:read" alsoRequires="stations:read"><RoutesPage user={user} /></RequirePermission>
            } />
            <Route path="routes/new" element={
              <RequirePermission user={user} permission="routes:manage" alsoRequires="stations:read"><NewRoutePage user={user} /></RequirePermission>
            } />
            <Route path="routes/follow-ups" element={
              <RequirePermission user={user} permission="routes:read" alsoRequires="stations:read"><FollowUpsPage user={user} /></RequirePermission>
            } />
            <Route path="routes/:id/edit" element={
              <RequirePermission user={user} permission="routes:manage" alsoRequires="stations:read">
                <RequirePermission user={user} permission="routes:read"><EditRoutePage user={user} /></RequirePermission>
              </RequirePermission>
            } />
            <Route path="routes/:id" element={
              <RequirePermission user={user} permission="routes:read" alsoRequires="stations:read"><RouteDetailsPage user={user} /></RequirePermission>
            } />
            <Route path="*" element={<PageUnavailable title="Page not found" description="Check the address or return to the overview." />} />
          </Routes>
        </div>
      </Main>
    </div>
  );
}

function RequirePermission({ user, permission, alsoRequires, children }: {
  user: User;
  permission: Permission;
  alsoRequires?: Permission;
  children: ReactNode;
}) {
  if (hasPermission(user, permission) && (!alsoRequires || hasPermission(user, alsoRequires))) return children;

  return <PageUnavailable title="Access restricted" description="Your account does not have permission to open this page." />;
}

function PageUnavailable({ title, description }: { title: string; description: string }) {
  return (
    <>
      <PageHeading title={title} description={description} />
      <Link to="/">Back to overview</Link>
    </>
  );
}

function Overview({ user }: { user: User }) {
  const links = availableSections(user);
  const { state } = useLocation();

  return (
    <>
      <PageHeading title="Maintenance overview" description="Manage lift station records and staff access." />
      <Notice>{typeof state?.notice === "string" && state.notice}</Notice>
      {links.length > 0 ? (
        <ul className="overview-list" aria-label="Administration tools">
          {links.map(({ to, label, description, icon }) => (
            <li key={to} className="panel overview-card">
              <h2><Link to={to}><span className="overview-icon"><Icon glyph={icon} size={19} /></span>{label}</Link></h2>
              <p>{description}</p>
            </li>
          ))}
        </ul>
      ) : <p className="panel">No administration tools are assigned to this account.</p>}
    </>
  );
}
