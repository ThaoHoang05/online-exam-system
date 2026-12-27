import { ChiiAuth } from "@/features/student-chii/ChiiAuth";

export const metadata = { title: "Đăng nhập" };

export default function Page() {
  return <ChiiAuth mode="login" />;
}
