import { Navigate, Route, Routes } from "react-router-dom";
import { RequireRole, useAuth } from "@/lib/auth";
import { FullPageSpinner } from "@/components/ui/feedback";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { PortalLayout } from "@/components/layout/PortalLayout";
import { LoginPage } from "@/pages/auth/LoginPage";
import { ForgotPasswordPage, SetPasswordPage } from "@/pages/auth/PasswordPages";
import { DashboardPage } from "@/pages/admin/DashboardPage";
import { LessonDetailPage, LessonFormPage, LessonsPage } from "@/pages/admin/LessonsPages";
import { GroupDetailPage, GroupsPage } from "@/pages/admin/GroupsPages";
import { InstructorDetailPage, InstructorFormPage, InstructorsPage } from "@/pages/admin/InstructorsPages";
import { SubmissionEditPage, SubmissionReviewPage, SubmissionsPage } from "@/pages/admin/SubmissionsPages";
import { NotificationsPage } from "@/pages/admin/NotificationsPage";
import { SettingsPage } from "@/pages/admin/SettingsPage";
import { PortalAccountPage, PortalLessonPage, PortalLessonsPage } from "@/pages/portal/PortalPages";
import { NotFoundPage } from "@/pages/NotFoundPage";

/** Signed-in users who open a public auth page go to their start page. */
function PublicOnly({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (user) return <Navigate to={user.role === "ADMIN" ? "/" : "/portal"} replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <Routes>
      {/* LoginPage handles signed-in users itself, honouring ?next= */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<PublicOnly><ForgotPasswordPage /></PublicOnly>} />
      <Route path="/accept-invite" element={<SetPasswordPage mode="invite" />} />
      <Route path="/reset-password" element={<SetPasswordPage mode="reset" />} />

      <Route element={<RequireRole role="ADMIN"><AdminLayout /></RequireRole>}>
        <Route index element={<DashboardPage />} />
        <Route path="groups" element={<GroupsPage />} />
        <Route path="groups/:id" element={<GroupDetailPage />} />
        <Route path="lessons" element={<LessonsPage />} />
        <Route path="lessons/new" element={<LessonFormPage />} />
        <Route path="lessons/:id" element={<LessonDetailPage />} />
        <Route path="lessons/:id/edit" element={<LessonFormPage />} />
        <Route path="instructors" element={<InstructorsPage />} />
        <Route path="instructors/new" element={<InstructorFormPage />} />
        <Route path="instructors/:id" element={<InstructorDetailPage />} />
        <Route path="instructors/:id/edit" element={<InstructorFormPage />} />
        <Route path="submissions" element={<SubmissionsPage />} />
        <Route path="submissions/record" element={<SubmissionEditPage mode="record" />} />
        <Route path="submissions/:id" element={<SubmissionReviewPage />} />
        <Route path="submissions/:id/edit" element={<SubmissionEditPage mode="edit" />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>

      <Route path="portal" element={<RequireRole role="INSTRUCTOR"><PortalLayout /></RequireRole>}>
        <Route index element={<PortalLessonsPage />} />
        <Route path="lessons/:id" element={<PortalLessonPage />} />
        <Route path="account" element={<PortalAccountPage />} />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
