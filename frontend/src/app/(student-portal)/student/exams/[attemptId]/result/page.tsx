import { Suspense } from "react";
import { PageLoading } from "@/components/ui/PageLoading";
import { ResultView } from "@/features/student/ResultView";

export const metadata = { title: "Kết quả bài thi" };

export default async function Page({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  return (
    <Suspense fallback={<PageLoading />}>
      <ResultView mode="exam" targetId={attemptId} />
    </Suspense>
  );
}
