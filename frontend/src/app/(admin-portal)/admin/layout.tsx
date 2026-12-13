import type { ReactNode } from "react";
import { ChiiHeader } from "@/features/student-chii/ChiiHeader";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <ChiiHeader role="ADMIN" />
      <main style={{ flex: 1, width: "100%", maxWidth: 1320, margin: "0 auto", padding: "24px 24px 56px" }}>
        {children}
      </main>
    </div>
  );
}
