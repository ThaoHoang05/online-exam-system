import Link from "next/link";
import { UsaBunny } from "@/components/mascot/ChiikawaMascots";

export const metadata = { title: "Admin" };

export default function AdminDashboardPlaceholder() {
  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
      <div
        style={{
          maxWidth: 460,
          width: "100%",
          background: "#fff",
          border: "2px solid var(--border-strong)",
          borderRadius: 28,
          boxShadow: "var(--shadow-card)",
          padding: 32,
          textAlign: "center",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 14,
        }}
      >
        <UsaBunny size={78} />
        <h1 style={{ margin: 0, fontSize: "1.5rem", fontWeight: 900 }}>Role Admin</h1>
        <p style={{ margin: 0, color: "var(--ink-muted)", fontWeight: 600 }}>
          Khu vực dành cho quản trị viên — sẵn sàng xây giao diện Chii tiếp theo.
        </p>
        <Link href="/login" className="cute-btn cute-btn-primary">
          ← Về đăng nhập / đổi role
        </Link>
      </div>
    </div>
  );
}
