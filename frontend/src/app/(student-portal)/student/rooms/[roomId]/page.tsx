import { Suspense } from "react";
import { PageLoading } from "@/components/ui/PageLoading";
import { RoomDetailView } from "@/features/student/RoomDetailView";

export const metadata = { title: "Chi tiết phòng thi" };

export default function Page({ params }: { params: Promise<{ roomId: string }> }) {
  return (
    <Suspense fallback={<PageLoading />}>
      {params.then(({ roomId }) => <RoomDetailView roomId={roomId} />)}
    </Suspense>
  );
}
