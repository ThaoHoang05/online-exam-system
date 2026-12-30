import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AuthExpiredWatcher } from "@/components/AuthExpiredWatcher";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ChiiExam · Thi trực tuyến", template: "%s | ChiiExam" },
  description: "Hệ thống thi trắc nghiệm trực tuyến phong cách dễ thương",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <AuthExpiredWatcher />
        {children}
      </body>
    </html>
  );
}
