import { RoomDetailView } from "@/features/student-chii/RoomDetailView";

export const metadata = { title: "Chi tiết phòng thi" };

export default async function Page({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  return <RoomDetailView roomId={roomId} />;
}
