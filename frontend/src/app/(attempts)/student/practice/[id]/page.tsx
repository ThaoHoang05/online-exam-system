import { Suspense } from "react";
import { ChiiExamWorkspace } from "@/features/student-chii/ChiiExamWorkspace";
import { PageLoading } from "@/components/ui/PageLoading";

export const metadata = { title: "Làm bài luyện tập" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<PageLoading />}>
      <ChiiExamWorkspace mode="practice" targetId={id} />
    </Suspense>
  );
}
