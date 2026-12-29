import { Suspense } from "react";
import { PageLoading } from "@/components/ui/PageLoading";
import { TeacherTopicQuestionsView } from "@/features/teacher/TeacherTopicQuestionsView";

export const metadata = { title: "Quản lý câu hỏi · Giảng viên" };

async function TopicQuestionsContent({
  params,
}: {
  params: Promise<{ subjectId: string; topicId: string }>;
}) {
  const { subjectId, topicId } = await params;
  return <TeacherTopicQuestionsView subjectId={subjectId} topicId={topicId} />;
}

export default function Page({
  params,
}: {
  params: Promise<{ subjectId: string; topicId: string }>;
}) {
  return (
    <Suspense fallback={<PageLoading />}>
      <TopicQuestionsContent params={params} />
    </Suspense>
  );
}
