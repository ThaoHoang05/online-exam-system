import { Suspense } from "react";
import { PageLoading } from "@/components/ui/PageLoading";
import { RoomDetailView } from "@/features/student-chii/RoomDetailView";

export const metadata = { title: "Chi tiết phòng thi" };

export default async function Page({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  return (
    <Suspense fallback={<PageLoading />}>
      <RoomDetailView roomId={roomId} />
    </Suspense>
  );
}
