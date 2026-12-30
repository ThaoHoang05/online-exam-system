import { Suspense } from "react";
import { PageLoading } from "@/components/ui/PageLoading";
import { ResultView } from "@/features/student/ResultView";

export const metadata = { title: "Kết quả bài thi" };

export default function Page({ params }: { params: Promise<{ attemptId: string }> }) {
  return (
    <Suspense fallback={<PageLoading />}>
      {params.then(({ attemptId }) => <ResultView mode="exam" targetId={attemptId} />)}
    </Suspense>
  );
}
