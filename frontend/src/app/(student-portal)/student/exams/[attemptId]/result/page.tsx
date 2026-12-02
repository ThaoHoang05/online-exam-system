import { Suspense } from "react";
import { PageLoading } from "@/components/ui/PageLoading";
import { ChiiResultView } from "@/features/student-chii/ChiiResultView";

export const metadata = { title: "Kết quả bài thi" };

export default async function Page({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  return (
    <Suspense fallback={<PageLoading />}>
      <ChiiResultView mode="exam" targetId={attemptId} />
    </Suspense>
  );
}
