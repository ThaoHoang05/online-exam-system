import { Suspense } from "react";
import { PageLoading } from "@/components/ui/PageLoading";
import { TeacherSubjectDetailView } from "@/features/teacher-chii/TeacherSubjectDetailView";

export const metadata = { title: "Chi tiết môn học · Giảng viên" };

export default async function Page({ params }: { params: Promise<{ subjectId: string }> }) {
  const { subjectId } = await params;
  return (
    <Suspense fallback={<PageLoading />}>
      <TeacherSubjectDetailView subjectId={subjectId} />
    </Suspense>
  );
}
