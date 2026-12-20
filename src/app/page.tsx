import { ArenaWorkspace } from "@/components/ArenaWorkspace";
import { PRELOADED_SPECS, getAllFixtures, type RecordedFixture } from "@/lib/fixtures/loader";

export default function HomePage() {
  const all = getAllFixtures();
  const fixtures: Record<string, RecordedFixture> = {};
  for (const f of all) {
    fixtures[f.specId] = f;
  }

  return <ArenaWorkspace specs={PRELOADED_SPECS} fixtures={fixtures} />;
}
