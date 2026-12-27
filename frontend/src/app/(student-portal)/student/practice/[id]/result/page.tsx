import { ChiiResultView } from "@/features/student-chii/ChiiResultView";

export const metadata = { title: "Kết quả luyện tập" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ChiiResultView mode="practice" targetId={id} />;
}
