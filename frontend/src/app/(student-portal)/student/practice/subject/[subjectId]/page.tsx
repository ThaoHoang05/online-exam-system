import { Suspense } from "react";
import { PageLoading } from "@/components/ui/PageLoading";
import { SubjectDetailView } from "@/features/student/SubjectDetailView";

export const metadata = { title: "Chi tiết môn học" };

export default function Page({ params }: { params: Promise<{ subjectId: string }> }) {
  return (
    <Suspense fallback={<PageLoading />}>
      {params.then(({ subjectId }) => <SubjectDetailView subjectId={subjectId} />)}
    </Suspense>
  );
}
