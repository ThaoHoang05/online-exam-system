import { Suspense } from "react";
import { PageLoading } from "@/components/ui/PageLoading";
import { TeacherRoomDetailView } from "@/features/teacher/TeacherRoomDetailView";

export const metadata = { title: "Chi tiết phòng thi · Giảng viên" };

export default function Page({ params }: { params: Promise<{ roomId: string }> }) {
  return (
    <Suspense fallback={<PageLoading />}>
      {params.then(({ roomId }) => <TeacherRoomDetailView roomId={roomId} />)}
    </Suspense>
  );
}
