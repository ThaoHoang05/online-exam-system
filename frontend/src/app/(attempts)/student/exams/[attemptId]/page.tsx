import { Suspense } from "react";
import { ExamWorkspace } from "@/features/student/ExamWorkspace";
import { PageLoading } from "@/components/ui/PageLoading";

export const metadata = { title: "Làm bài thi" };

export default function Page({ params }: { params: Promise<{ attemptId: string }> }) {
  return (
    <Suspense fallback={<PageLoading />}>
      {params.then(({ attemptId }) => <ExamWorkspace mode="exam" targetId={attemptId} />)}
    </Suspense>
  );
}
