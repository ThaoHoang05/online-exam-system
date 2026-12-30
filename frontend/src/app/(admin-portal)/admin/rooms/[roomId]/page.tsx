import { Suspense } from "react";
import { TeacherRoomDetailView } from "@/features/teacher/TeacherRoomDetailView";
import { PageLoading } from "@/components/ui/PageLoading";

export default function AdminRoomDetailPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  return (
    <Suspense fallback={<PageLoading />}>
      {params.then(({ roomId }) => <TeacherRoomDetailView roomId={roomId} />)}
    </Suspense>
  );
}
