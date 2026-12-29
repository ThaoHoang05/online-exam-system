import { AuthView } from "@/features/student/AuthView";

export const metadata = { title: "Đăng nhập" };

export default function Page() {
  return <AuthView mode="login" />;
}
