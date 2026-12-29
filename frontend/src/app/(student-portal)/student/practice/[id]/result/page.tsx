import { Suspense } from "react";
import { PageLoading } from "@/components/ui/PageLoading";
import { PracticeResultView } from "@/features/student/PracticeResultView";

export const metadata = { title: "Kết quả luyện tập" };

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageLoading />}>
      {params.then(({ id }) => <PracticeResultView attemptId={id} />)}
    </Suspense>
  );
}
