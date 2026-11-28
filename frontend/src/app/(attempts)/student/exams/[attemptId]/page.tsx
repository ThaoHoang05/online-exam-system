import { Suspense } from "react";
import { ChiiExamWorkspace } from "@/features/student-chii/ChiiExamWorkspace";
import { PageLoading } from "@/components/ui/PageLoading";

export const metadata = { title: "Làm bài thi" };

export default async function Page({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  return (
    <Suspense fallback={<PageLoading />}>
      <ChiiExamWorkspace mode="exam" targetId={attemptId} />
    </Suspense>
  );
}
