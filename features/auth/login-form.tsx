"use client";
import { useState, useSyncExternalStore } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import {
  Eye,
  EyeOff,
  LoaderCircle,
  ArrowUpRight,
  Mail,
  LockKeyhole,
} from "lucide-react";
import { loginSchema } from "@/validators/users";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
const subscribeToHydration = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

export function LoginForm() {
  const ready = useSyncExternalStore(
    subscribeToHydration,
    clientReady,
    serverReady,
  );
  const [error, setError] = useState(""),
    [visible, setVisible] = useState(false);
  const router = useRouter();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  });
  const submit = handleSubmit(async (values) => {
    setError("");
    try {
      const result = await signIn("credentials", {
        ...values,
        redirect: false,
      });
      if (!result?.ok || result.error) {
        setError(
          "Unable to sign in. Check your credentials or try again later.",
        );
        return;
      }
      router.refresh();
    } catch {
      setError("Unable to connect. Please try again.");
    }
  });
  return (
    <form method="post" onSubmit={submit} className="login-form" noValidate>
      <div className="form-field">
        <label htmlFor="email">Work email</label>
        <div className="input-icon">
          <Mail size={18} />
          <Input
            id="email"
            disabled={!ready}
            type="email"
            autoComplete="username"
            placeholder="you@department.gov.in"
            {...register("email")}
            aria-invalid={!!errors.email}
          />
        </div>
        {errors.email && <p className="field-error">{errors.email.message}</p>}
      </div>
      <div className="form-field">
        <div className="label-row">
          <label htmlFor="password">Password</label>
          <span>Assigned by your administrator</span>
        </div>
        <div className="input-icon">
          <LockKeyhole size={18} />
          <Input
            id="password"
            disabled={!ready}
            type={visible ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Enter your password"
            {...register("password")}
            aria-invalid={!!errors.password}
          />
          <button
            type="button"
            disabled={!ready}
            className="password-toggle"
            aria-label={visible ? "Hide password" : "Show password"}
            onClick={() => setVisible(!visible)}
          >
            {visible ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
        {errors.password && (
          <p className="field-error">{errors.password.message}</p>
        )}
      </div>
      {error && (
        <div role="alert" className="error-banner">
          {error}
        </div>
      )}
      <Button
        type="submit"
        disabled={!ready || isSubmitting}
        className="login-submit chai-solid"
      >
        {isSubmitting ? (
          <>
            <LoaderCircle className="spin" size={18} /> Signing in…
          </>
        ) : (
          <>
            Sign in to workspace <ArrowUpRight size={17} aria-hidden="true" />
          </>
        )}
      </Button>
    </form>
  );
}
