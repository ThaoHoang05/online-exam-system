import { TeacherRoomDetailView } from "@/features/teacher-chii/TeacherRoomDetailView";

export const metadata = { title: "Chi tiết phòng thi · Giảng viên" };

export default async function Page({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  return <TeacherRoomDetailView roomId={roomId} />;
}
