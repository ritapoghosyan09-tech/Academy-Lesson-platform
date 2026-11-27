import { Compass } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";

export function NotFoundPage() {
  const { user } = useAuth();
  const home = user?.role === "INSTRUCTOR" ? "/portal" : user ? "/" : "/login";
  return (
    <div className="flex min-h-[70dvh] items-center justify-center px-4">
      <div className="card w-full max-w-md">
        <EmptyState icon={<Compass className="size-5" />} title="Page not found" action={<ButtonLink to={home} variant="primary">{user ? "Go to the start page" : "Sign in"}</ButtonLink>}>
          The link may be old or mistyped.
        </EmptyState>
      </div>
    </div>
  );
}
