import { Suspense } from "react";
import { PageLoading } from "@/components/ui/PageLoading";
import { ResultView } from "@/features/student/ResultView";

export const metadata = { title: "Kết quả luyện tập" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<PageLoading />}>
      <ResultView mode="practice" targetId={id} />
    </Suspense>
  );
}
