import { Suspense } from "react";
import { ExamWorkspace } from "@/features/student/ExamWorkspace";
import { PageLoading } from "@/components/ui/PageLoading";

export const metadata = { title: "Làm bài thi" };

export default async function Page({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  return (
    <Suspense fallback={<PageLoading />}>
      <ExamWorkspace mode="exam" targetId={attemptId} />
    </Suspense>
  );
}
