import type { ReactNode } from "react";
import { ChiiHeader } from "@/features/student-chii/ChiiHeader";

export default function ProfileLayout({ children }: { children: ReactNode }) {
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <ChiiHeader />
      <main style={{ flex: 1, width: "100%", maxWidth: 880, margin: "0 auto", padding: "20px 20px 56px" }}>
        {children}
      </main>
    </div>
  );
}
