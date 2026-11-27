"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Plus,
  Search,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  Pencil,
  LoaderCircle,
  Users,
  ShieldCheck,
  Check,
  X,
} from "lucide-react";
import type { Role } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { roleLabels } from "@/lib/policy";
import { emailSchema, passwordSchema, roleSchema } from "@/validators/users";
type User = {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
};
type Meta = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};
const formSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: emailSchema,
  role: roleSchema,
  password: z.union([passwordSchema, z.literal("")]),
  isActive: z.boolean(),
});
type Values = z.infer<typeof formSchema>;
export function UserManagement({
  initialUsers,
  meta,
  currentUserId,
  filters,
}: {
  initialUsers: User[];
  meta: Meta;
  currentUserId: string;
  filters: { search: string; role: string };
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState(filters.search),
    [role, setRole] = useState(filters.role);
  const [editing, setEditing] = useState<User | null>(null),
    [open, setOpen] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busyId, setBusyId] = useState("");
  const {
    register,
    handleSubmit,
    reset,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: "",
      email: "",
      role: "GROUND_OFFICER",
      password: "",
      isActive: true,
    },
  });
  function navigate(page: number, searchValue = search, roleValue = role) {
    const params = new URLSearchParams({ page: String(page) });
    if (searchValue) params.set("search", searchValue);
    if (roleValue) params.set("role", roleValue);
    startTransition(() => router.push(`/admin/users?${params}`));
  }
  function showForm(user?: User) {
    setEditing(user ?? null);
    setError("");
    reset(
      user
        ? { ...user, password: "" }
        : {
            name: "",
            email: "",
            role: "GROUND_OFFICER",
            password: "",
            isActive: true,
          },
    );
    setOpen(true);
  }
  async function changeStatus(user: User) {
    setBusyId(user.id);
    setNotice("");
    try {
      const response = await fetch(`/api/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !user.isActive }),
      });
      const body = await response.json();
      if (!response.ok) {
        setNotice(body.error.message);
        return;
      }
      setNotice(`${user.name} ${user.isActive ? "deactivated" : "activated"}.`);
      router.refresh();
    } catch {
      setNotice("Unable to save this change. Please try again.");
    } finally {
      setBusyId("");
    }
  }
  const submit = handleSubmit(async (values) => {
    setError("");
    if (!editing && !values.password) {
      setFieldError("password", {
        message: "A password of at least 12 characters is required.",
      });
      return;
    }
    try {
      const body = {
        ...values,
        ...(values.password ? { password: values.password } : {}),
      } as Partial<Values>;
      if (!values.password) delete body.password;
      const response = await fetch(
        editing ? `/api/users/${editing.id}` : "/api/users",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        setError(result.error.message);
        return;
      }
      setOpen(false);
      setNotice(
        editing
          ? "Account updated. The change has been recorded."
          : "User created. Share their credentials through a secure channel.",
      );
      router.refresh();
    } catch {
      setError("Unable to save. Please try again.");
    }
  });
  return (
    <>
      <section className="panel users-panel" id="user-management">
        <div className="panel-heading">
          <div>
            <h2>
              User directory <span className="count-badge">{meta.total}</span>
            </h2>
            <p>Manage the people behind your response.</p>
          </div>
          <Button onClick={() => showForm()}>
            <Plus size={17} /> Add user
          </Button>
        </div>
        <form
          className="table-toolbar"
          onSubmit={(e) => {
            e.preventDefault();
            navigate(1);
          }}
        >
          <div className="input-icon search-input">
            <Search size={17} />
            <Input
              aria-label="Search users"
              placeholder="Search by name or email…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="toolbar-right">
            <SlidersHorizontal size={16} />
            <select
              aria-label="Filter by role"
              value={role}
              onChange={(e) => {
                setRole(e.target.value);
                navigate(1, search, e.target.value);
              }}
            >
              <option value="">All roles</option>
              <option value="ADMIN">Administrator</option>
              <option value="AUTHORITY">Authority</option>
              <option value="GROUND_OFFICER">Ground officer</option>
            </select>
            <Button
              variant="outline"
              size="sm"
              type="submit"
              disabled={pending}
            >
              Search
            </Button>
          </div>
        </form>
        {notice && (
          <div role="status" className="notice-banner">
            {notice}
            <button
              aria-label="Dismiss notification"
              onClick={() => setNotice("")}
            >
              <X size={15} />
            </button>
          </div>
        )}
        <div className="table-scroll" aria-busy={pending}>
          <table>
            <thead>
              <tr>
                <th>USER</th>
                <th>ROLE</th>
                <th>STATUS</th>
                <th>DATE ADDED</th>
                <th className="text-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {initialUsers.map((user) => (
                <tr key={user.id}>
                  <td>
                    <div className="table-user">
                      <div
                        className={`user-avatar avatar-${user.role.toLowerCase()}`}
                      >
                        {user.name
                          .split(" ")
                          .map((s) => s[0])
                          .slice(0, 2)
                          .join("")}
                      </div>
                      <div>
                        <strong>
                          {user.name}{" "}
                          {user.id === currentUserId && (
                            <span className="you-tag">You</span>
                          )}
                        </strong>
                        <span>{user.email}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span
                      className={`role-badge badge-${user.role.toLowerCase()}`}
                    >
                      {user.role === "ADMIN" ? (
                        <ShieldCheck size={12} />
                      ) : (
                        <Users size={12} />
                      )}{" "}
                      {roleLabels[user.role]}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`status-badge ${user.isActive ? "active" : "inactive"}`}
                    >
                      <span />
                      {user.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="date-cell">
                    {new Date(user.createdAt).toLocaleDateString("en-GB", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                      timeZone: "Asia/Kolkata",
                    })}
                  </td>
                  <td>
                    <div className="table-actions">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Edit ${user.name}`}
                        onClick={() => showForm(user)}
                      >
                        <Pencil size={14} /> Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busyId === user.id}
                        onClick={() => changeStatus(user)}
                      >
                        {busyId === user.id ? (
                          <LoaderCircle className="spin" size={14} />
                        ) : user.isActive ? (
                          "Deactivate"
                        ) : (
                          "Activate"
                        )}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {initialUsers.length === 0 && (
            <div className="empty-state">
              <Users size={28} />
              <h3>No users found</h3>
              <p>
                {search || role
                  ? "Try a different name, email, or role."
                  : "Create an account to start building your team."}
              </p>
            </div>
          )}
        </div>
        <div className="table-footer">
          <span>
            {meta.total
              ? `Showing ${(meta.page - 1) * meta.pageSize + 1}–${Math.min(meta.page * meta.pageSize, meta.total)} of ${meta.total} users`
              : "0 users"}
          </span>
          <div>
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous page"
              disabled={meta.page <= 1 || pending}
              onClick={() => navigate(meta.page - 1)}
            >
              <ChevronLeft size={15} />
            </Button>
            <span>
              Page {meta.page} of {Math.max(1, meta.totalPages)}
            </span>
            <Button
              variant="outline"
              size="icon"
              aria-label="Next page"
              disabled={meta.page >= meta.totalPages || pending}
              onClick={() => navigate(meta.page + 1)}
            >
              <ChevronRight size={15} />
            </Button>
          </div>
        </div>
      </section>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>
            {editing ? "Edit account" : "Add a team member"}
          </DialogTitle>
          <DialogDescription>
            {editing
              ? "Changes apply to the user’s next request and are recorded in the audit log."
              : "Create an authorized operational account. No invitation email is sent."}
          </DialogDescription>
          <form className="user-form" onSubmit={submit} noValidate>
            {(["name", "email", "password"] as const).map((field) => (
              <div className="form-field" key={field}>
                <label htmlFor={`user-${field}`}>
                  {field === "name"
                    ? "Full name"
                    : field === "email"
                      ? "Work email"
                      : editing
                        ? "New password (optional)"
                        : "Initial password"}
                </label>
                <Input
                  id={`user-${field}`}
                  type={
                    field === "password"
                      ? "password"
                      : field === "email"
                        ? "email"
                        : "text"
                  }
                  autoComplete={field === "password" ? "new-password" : "off"}
                  {...register(field)}
                />
                {field === "password" && (
                  <small className="muted">
                    12–72 characters. Share using a secure channel.
                  </small>
                )}
                {errors[field] && (
                  <p className="field-error">{errors[field]?.message}</p>
                )}
              </div>
            ))}
            <div className="form-field">
              <label htmlFor="user-role">Operational role</label>
              <select id="user-role" {...register("role")}>
                <option value="ADMIN">Administrator</option>
                <option value="AUTHORITY">Authority</option>
                <option value="GROUND_OFFICER">Ground officer</option>
              </select>
            </div>
            <label className="checkbox-label">
              <input type="checkbox" {...register("isActive")} /> Active account
            </label>
            {error && (
              <div role="alert" className="error-banner">
                {error}
              </div>
            )}
            <div className="dialog-actions">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? (
                  <LoaderCircle className="spin" size={16} />
                ) : (
                  <Check size={16} />
                )}{" "}
                {editing ? "Save changes" : "Create user"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
