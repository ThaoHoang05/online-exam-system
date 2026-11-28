import { ChiiResultView } from "@/features/student-chii/ChiiResultView";

export const metadata = { title: "Kết quả bài thi" };

export default async function Page({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  return <ChiiResultView mode="exam" targetId={attemptId} />;
}
