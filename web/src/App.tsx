import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { loadSession } from "./session";
import LoginPage from "./pages/LoginPage";
import AppLayout from "./layout/AppLayout";
import HomePage from "./pages/HomePage";
import ImportPage from "./pages/ImportPage";
import StudentsPage from "./pages/StudentsPage";
import StudentDetailPage from "./pages/StudentDetailPage";
import StatsPage from "./pages/StatsPage";
import AdminPage from "./pages/AdminPage";
import PlaceholderPage from "./pages/PlaceholderPage";
import CoursesPage from "./pages/CoursesPage";
import FilterPage from "./pages/FilterPage";
import GraduationPage from "./pages/GraduationPage";
import AuditLogPage from "./pages/AuditLogPage";

function PrivateRoute({ children }: { children: ReactNode }) {
  return loadSession() ? children : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/app"
        element={
          <PrivateRoute>
            <AppLayout />
          </PrivateRoute>
        }
      >
        <Route index element={<HomePage />} />
        <Route path="import" element={<ImportPage />} />
        <Route path="students" element={<StudentsPage />} />
        <Route path="students/:id" element={<StudentDetailPage />} />
        <Route path="courses" element={<CoursesPage />} />
        <Route path="stats" element={<StatsPage />} />
        <Route path="graduation" element={<GraduationPage />} />
        <Route path="audit" element={<AuditLogPage />} />
        <Route path="admin" element={<AdminPage />} />
        <Route
          path="completion"
          element={
            <PlaceholderPage
              title="结业条件设置"
              body="Streamlit 版依赖 MySQL/SQLite 的 completion_rule 等表。Mongo 版将使用独立集合（按学年版本化规则）并在后续迭代接入；当前请继续使用旧库或 Excel 维护规则。"
            />
          }
        />
        <Route
          path="report"
          element={<FilterPage />}
        />
      </Route>
      <Route path="/" element={<Navigate to="/app" replace />} />
      <Route path="*" element={<Navigate to="/app" replace />} />
    </Routes>
  );
}
