import { AuthView } from "@/features/student/AuthView";

export const metadata = { title: "Đăng ký" };

export default function Page() {
  return <AuthView mode="register" />;
}
