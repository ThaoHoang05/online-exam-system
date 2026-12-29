import { TeacherRoomsGrid } from "@/features/teacher/TeacherRoomsGrid";

export default function AdminRoomsPage() {
  return (
    <TeacherRoomsGrid
      scope="ALL"
      basePath="/admin/rooms"
      title="Quản lý phòng thi toàn hệ thống"
    />
  );
}
