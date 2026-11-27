import { changePasswordSchema } from "@shared/schemas";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/feedback";
import { Field, FormError, useForm } from "@/components/ui/form";

const EMPTY = { currentPassword: "", newPassword: "", confirmPassword: "" };

/** Change the signed-in user's password (admin settings and instructor portal). */
export function ChangePasswordForm() {
  const f = useForm(EMPTY);
  const toast = useToast();
  return (
    <form noValidate className="max-w-md space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      const ok = await f.submit(changePasswordSchema, f.values, () => api<{ ok: true }>("/auth/password", { method: "PUT", body: f.values }));
      if (ok) {
        f.setValues(EMPTY);
        f.setDirty(false);
        toast.success("Password changed. Other devices were signed out.");
      }
    }}>
      <FormError message={f.formError} />
      <Field id="currentPassword" label="Current password" error={f.errors.currentPassword}>
        <input id="currentPassword" type="password" autoComplete="current-password" className={f.cls("currentPassword")} value={f.values.currentPassword} onChange={(e) => f.set("currentPassword", e.target.value)} {...f.props("currentPassword")} />
      </Field>
      <Field id="newPassword" label="New password" error={f.errors.newPassword} hint="At least 10 characters.">
        <input id="newPassword" type="password" autoComplete="new-password" className={f.cls("newPassword")} value={f.values.newPassword} onChange={(e) => f.set("newPassword", e.target.value)} {...f.props("newPassword")} />
      </Field>
      <Field id="confirmPassword" label="Confirm new password" error={f.errors.confirmPassword}>
        <input id="confirmPassword" type="password" autoComplete="new-password" className={f.cls("confirmPassword")} value={f.values.confirmPassword} onChange={(e) => f.set("confirmPassword", e.target.value)} {...f.props("confirmPassword")} />
      </Field>
      <Button type="submit" variant="primary" loading={f.busy}>Change password</Button>
    </form>
  );
}
