import { Suspense } from "react";
import { PageLoading } from "@/components/ui/PageLoading";
import { ChiiResultView } from "@/features/student-chii/ChiiResultView";

export const metadata = { title: "Kết quả luyện tập" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<PageLoading />}>
      <ChiiResultView mode="practice" targetId={id} />
    </Suspense>
  );
}
