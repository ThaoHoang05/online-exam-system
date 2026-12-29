import { Suspense } from "react";
import { TeacherRoomDetailView } from "@/features/teacher/TeacherRoomDetailView";
import { PageLoading } from "@/components/ui/PageLoading";

export default async function AdminRoomDetailPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  return (
    <Suspense fallback={<PageLoading />}>
      <TeacherRoomDetailView roomId={roomId} />
    </Suspense>
  );
}
