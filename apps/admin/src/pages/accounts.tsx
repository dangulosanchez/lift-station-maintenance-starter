import { Plus } from "lucide-react";
import {
  canDelegate,
  effectivePermissions,
  PERMISSIONS,
  PERMISSION_LABELS,
  ROLE_LABELS,
  ROLE_PERMISSIONS,
  ROLES,
} from "@pm/contracts";
import type { Permission, Role, User } from "@pm/contracts";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { errorMessage } from "../api";
import { Button, Notice, SelectField, TextField } from "../components/controls";
import { DirectorySearch, matchesDirectoryQuery } from "../components/directory";
import { Icon } from "../components/icon";
import { PageHeading } from "../components/layout";
import { ResourceState } from "../components/resource-state";
import { useSession } from "../session";
import { useResource } from "../use-resource";

type UserList = { users: User[] };

function accessRestriction(operator: User, target: User) {
  if (target.id === operator.id) return "Your account";
  if (target.protected) return "Protected account";
  const configuredPermissions = effectivePermissions(target.role, target.permissionOverrides);
  if (!canDelegate(operator.permissions, configuredPermissions)) return "Outside your permissions";
}

export function AccountsPage({ user }: { user: User }) {
  const { resource, retry } = useResource<UserList>("/admin/users");
  const { state } = useLocation();
  const [query, setQuery] = useState("");
  const accounts = resource.status === "ready" ? resource.data.users : [];
  const matches = accounts.filter((account) => matchesDirectoryQuery(query, account.name, account.email, ROLE_LABELS[account.role]));

  return (
    <>
      <PageHeading
        title="Accounts"
        description="Manage access for maintenance staff and administrators."
        actions={<Link className="button button--primary" to="/accounts/new"><Icon glyph={Plus} size={16} />Add account</Link>}
      />
      <Notice>{typeof state?.notice === "string" && state.notice}</Notice>
      {resource.status === "loading" && <ResourceState loading="Loading accounts…" retry={retry} />}
      {resource.status === "failed" && <ResourceState error={resource.message} retry={retry} />}
      {resource.status === "ready" && (accounts.length > 0 ? (
        <div className="directory">
          <DirectorySearch
            label="Search accounts"
            hint="Name, email, or role"
            value={query}
            onChange={setQuery}
            count={matches.length}
            total={accounts.length}
            noun="account"
          />
          {matches.length > 0 ? (
            <ul className="directory-list" role="list" aria-label="Accounts">
              {matches.map((account) => {
                const restriction = accessRestriction(user, account);
                return (
                  <li key={account.id} className="directory-row account-row">
                    <div className="directory-identity">
                      <h2>{account.name}</h2>
                      <p>{account.email}</p>
                    </div>
                    <div className="account-access">
                      <p>{ROLE_LABELS[account.role]}</p>
                      <AccountStatus active={account.active} />
                    </div>
                    <div className="directory-action">
                      {restriction ? <p>{restriction}</p> : (
                        <Link to={`/accounts/${account.id}`} aria-label={`Edit access for ${account.name}`}>
                          Edit access
                        </Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : <p className="panel directory-empty">No accounts match this search.</p>}
        </div>
      ) : <p className="panel">No accounts are available.</p>)}
    </>
  );
}

function AccountStatus({ active }: { active: boolean }) {
  return <span className={`account-status ${active ? "account-status--active" : ""}`}>{active ? "Active" : "Inactive"}</span>;
}

export function NewAccountPage({ user }: { user: User }) {
  return (
    <>
      <PageHeading title="Add account" description="Create an account and set its initial access." />
      <AccountForm user={user} />
    </>
  );
}

export function EditAccountPage({ user }: { user: User }) {
  const { id } = useParams();
  const { resource, retry } = useResource<UserList>("/admin/users");

  const account = resource.status === "ready" ? resource.data.users.find((entry) => entry.id === id) : undefined;
  const restriction = account ? accessRestriction(user, account) : undefined;

  return (
    <>
      <PageHeading title="Edit account access" description={account ? `${account.name} · ${account.email}` : undefined} />
      {resource.status === "loading" && <ResourceState loading="Loading account…" retry={retry} />}
      {resource.status === "failed" && <ResourceState error={resource.message} retry={retry} />}
      {resource.status === "ready" && (
        account && !restriction ? <AccountForm user={user} account={account} key={account.id} /> : (
          <div className="panel stack">
            <p>{restriction ?? "We couldn’t find that account."}</p>
            <Link to="/accounts">Back to accounts</Link>
          </div>
        )
      )}
    </>
  );
}

function AccountForm({ user, account }: { user: User; account?: User }) {
  const { api } = useSession();
  const navigate = useNavigate();
  const [role, setRole] = useState<Role>(account?.role ?? "technician");
  const [submitting, setSubmitting] = useState(false);
  const [problem, setProblem] = useState("");
  const overridesDisclosure = useRef<HTMLDetailsElement>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const permissionOverrides = { grant: [] as Permission[], revoke: [] as Permission[] };

    for (const permission of PERMISSIONS) {
      const setting = data.get(permission);
      if (setting === "grant" || setting === "revoke") permissionOverrides[setting].push(permission);
    }

    const requested = effectivePermissions(role, permissionOverrides);
    if (!canDelegate(user.permissions, requested)) {
      const missing = requested.filter((permission) => !user.permissions.includes(permission));
      setProblem(`Select Deny for each permission outside your access (${missing.map((permission) => PERMISSION_LABELS[permission]).join(", ")}).`);
      if (overridesDisclosure.current) overridesDisclosure.current.open = true;
      return;
    }

    setSubmitting(true);
    setProblem("");
    try {
      if (account) {
        await api<{ user: User }>(`/admin/users/${encodeURIComponent(account.id)}`, {
          method: "PATCH",
          body: JSON.stringify({ role, active: data.get("account-status") === "active", permissionOverrides }),
        });
      } else {
        await api<{ user: User }>("/admin/users", {
          method: "POST",
          body: JSON.stringify({
            name: data.get("name"),
            email: data.get("email"),
            password: data.get("password"),
            role,
            permissionOverrides,
          }),
        });
      }
      navigate("/accounts", { replace: true, state: { notice: account ? "Account access saved." : "Account created." } });
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="panel form-panel" onSubmit={handleSubmit} aria-busy={submitting}>
      <Notice kind="error">{problem}</Notice>
      {!account && (
        <fieldset className="form-section">
          <legend>Account details</legend>
          <TextField name="name" label="Full name" autoComplete="off" required maxLength={120} />
          <TextField name="email" label="Email address" type="email" autoComplete="off" required maxLength={254} />
          <TextField
            name="password"
            label="Initial password"
            type="password"
            autoComplete="new-password"
            hint="Use at least 12 characters."
            required
            minLength={12}
            maxLength={128}
          />
        </fieldset>
      )}
      <fieldset className="form-section">
        <legend>Access</legend>
        <SelectField name="role" label="Role" value={role} onChange={(event) => setRole(event.currentTarget.value as Role)}>
          {ROLES.map((option) => <option key={option} value={option}>{ROLE_LABELS[option]}</option>)}
        </SelectField>
        {account && (
          <SelectField name="account-status" label="Account status" defaultValue={account.active ? "active" : "inactive"} hint="Inactive accounts cannot sign in or use existing sessions.">
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </SelectField>
        )}
        <details className="permission-details" ref={overridesDisclosure}>
          <summary>Permission overrides</summary>
          <fieldset>
            <legend className="visually-hidden">Permission overrides</legend>
            <p className="field-hint">Each permission inherits from the role unless you choose Allow or Deny.</p>
            <div className="permission-grid">
              {PERMISSIONS.map((permission) => {
                const overrides = account?.permissionOverrides;
                const defaultValue = overrides?.grant.includes(permission) ? "grant" : overrides?.revoke.includes(permission) ? "revoke" : "inherit";
                return (
                  <SelectField key={permission} name={permission} label={PERMISSION_LABELS[permission]} defaultValue={defaultValue}>
                    <option value="inherit">Use role default ({ROLE_PERMISSIONS[role].some((allowed) => allowed === permission) ? "allowed" : "denied"})</option>
                    <option value="grant" disabled={!user.permissions.includes(permission)}>Allow</option>
                    <option value="revoke">Deny</option>
                  </SelectField>
                );
              })}
            </div>
          </fieldset>
        </details>
      </fieldset>
      <div className="form-actions">
        <Button type="submit" disabled={submitting}>
          {submitting ? "Saving…" : account ? "Save access" : "Create account"}
        </Button>
        <Link to="/accounts">Cancel</Link>
      </div>
    </form>
  );
}
