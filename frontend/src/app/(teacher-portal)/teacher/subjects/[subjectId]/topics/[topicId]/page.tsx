import { TeacherTopicQuestionsView } from "@/features/teacher-chii/TeacherTopicQuestionsView";

export const metadata = { title: "Quản lý câu hỏi · Giáo viên" };

export default async function Page({
  params,
}: {
  params: Promise<{ subjectId: string; topicId: string }>;
}) {
  const { subjectId, topicId } = await params;
  return <TeacherTopicQuestionsView subjectId={subjectId} topicId={topicId} />;
}
