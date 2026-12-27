import { ChiiProfile } from "@/features/student-chii/ChiiProfile";

export const metadata = { title: "Tài khoản" };

export default function Page() {
  return <ChiiProfile security />;
}
