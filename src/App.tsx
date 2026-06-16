import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { Overview } from "@/pages/Overview";
import { SiteDetail } from "@/pages/SiteDetail";
import { DrawArea } from "@/pages/DrawArea";
import { NotFound } from "@/pages/NotFound";

export default function App() {
  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<Overview />} />
        <Route path="/sites/:siteId" element={<SiteDetail />} />
        <Route path="/captain" element={<DrawArea />} />
        <Route path="/draw" element={<Navigate to="/captain" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </AppShell>
  );
}
