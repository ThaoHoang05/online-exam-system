import { Suspense } from "react";
import { ExamWorkspace } from "@/features/student/ExamWorkspace";
import { PageLoading } from "@/components/ui/PageLoading";

export const metadata = { title: "Làm bài luyện tập" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<PageLoading />}>
      <ExamWorkspace mode="practice" targetId={id} />
    </Suspense>
  );
}
