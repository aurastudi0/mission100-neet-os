import mergedSchedule from "@/data/merged_schedule.json";
import { getTodayIST } from "@/lib/dateLock";
import MissionCalendarClient, { LectureItem } from "@/components/MissionCalendarClient";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const todayIST = getTodayIST();
  const lectures = mergedSchedule.lectures as LectureItem[];
  return <MissionCalendarClient lectures={lectures} initialTodayIST={todayIST} />;
}
