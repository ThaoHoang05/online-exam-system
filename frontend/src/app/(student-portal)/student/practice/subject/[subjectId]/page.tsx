import { Suspense } from "react";
import { PageLoading } from "@/components/ui/PageLoading";
import { SubjectDetailView } from "@/features/student-chii/SubjectDetailView";

export const metadata = { title: "Chi tiết môn học" };

export default async function Page({ params }: { params: Promise<{ subjectId: string }> }) {
  const { subjectId } = await params;
  return (
    <Suspense fallback={<PageLoading />}>
      <SubjectDetailView subjectId={subjectId} />
    </Suspense>
  );
}
