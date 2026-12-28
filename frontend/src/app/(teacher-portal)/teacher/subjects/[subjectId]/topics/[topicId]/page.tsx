import { Suspense } from "react";
import { PageLoading } from "@/components/ui/PageLoading";
import { TeacherTopicQuestionsView } from "@/features/teacher-chii/TeacherTopicQuestionsView";

export const metadata = { title: "Quản lý câu hỏi · Giảng viên" };

export default async function Page({
  params,
}: {
  params: Promise<{ subjectId: string; topicId: string }>;
}) {
  const { subjectId, topicId } = await params;
  return (
    <Suspense fallback={<PageLoading />}>
      <TeacherTopicQuestionsView subjectId={subjectId} topicId={topicId} />
    </Suspense>
  );
}
