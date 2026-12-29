import { ChiiAuth } from "@/features/student/ChiiAuth";

export const metadata = { title: "Đăng ký" };

export default function Page() {
  return <ChiiAuth mode="register" />;
}
