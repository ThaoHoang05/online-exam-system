import { Suspense } from "react";
import { PageLoading } from "@/components/ui/PageLoading";
import { PracticeWorkspace } from "@/features/student/PracticeWorkspace";

export const metadata = { title: "Làm bài luyện tập" };

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageLoading />}>
      {params.then(({ id }) => <PracticeWorkspace attemptId={id} />)}
    </Suspense>
  );
}
