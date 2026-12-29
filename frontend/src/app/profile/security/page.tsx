import { ProfileView } from "@/features/student/ProfileView";

export const metadata = { title: "Tài khoản" };

export default function Page() {
  return <ProfileView security />;
}
