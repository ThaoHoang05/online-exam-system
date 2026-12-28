import { TeacherSubjectDetailView } from "@/features/teacher-chii/TeacherSubjectDetailView";

export const metadata = { title: "Chi tiết môn học · Giáo viên" };

export default async function Page({ params }: { params: Promise<{ subjectId: string }> }) {
  const { subjectId } = await params;
  return <TeacherSubjectDetailView subjectId={subjectId} />;
}
