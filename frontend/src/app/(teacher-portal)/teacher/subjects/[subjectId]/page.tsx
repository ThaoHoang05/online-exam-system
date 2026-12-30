import { Suspense } from "react";
import { PageLoading } from "@/components/ui/PageLoading";
import { TeacherSubjectDetailView } from "@/features/teacher/TeacherSubjectDetailView";

export const metadata = { title: "Chi tiết môn học · Giảng viên" };

export default function Page({ params }: { params: Promise<{ subjectId: string }> }) {
  return (
    <Suspense fallback={<PageLoading />}>
      {params.then(({ subjectId }) => <TeacherSubjectDetailView subjectId={subjectId} />)}
    </Suspense>
  );
}
