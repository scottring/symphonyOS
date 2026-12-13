// src/shell/appRegistry.ts
import type { AppDef } from './types';
import { wallV2AppDef } from '@/apps/wall-v2';
import { tasksAppDef } from '@/apps/tasks';
import { homeAppDef } from '@/apps/home';
import { mealsAppDef } from '@/apps/meals';
import { settingsAppDef } from '@/apps/settings';
import { historyAppDef } from '@/apps/history';
import { listsAppDef } from '@/apps/lists';
import { contactsAppDef } from '@/apps/contacts';
import { documentsAppDef } from '@/apps/documents';
import { loginsAppDef } from '@/apps/logins';
import { notesAppDef } from '@/apps/notes';
import { discussionsAppDef } from '@/apps/discussions';
import { routinesAppDef } from '@/apps/routines';
// import { medsAppDef } from '@/apps/meds';  // withheld — see the note below
// import { projectsAppDef } from '@/apps/projects';  // hidden — see the note below
import { goalsAppDef } from '@/apps/goals';
import { monthPlanAppDef, seasonPlanAppDef, yearPlanAppDef } from '@/apps/plan';
import { guideAppDef } from '@/apps/guide';
import { familyAppDef } from '@/apps/family';
import { overviewAppDef } from '@/apps/overview';
import { choicesAppDef } from '@/apps/choices';
import { schoolDigestAppDef } from '@/apps/school-digest';

export type AppRegistry = ReadonlyArray<AppDef>;

export function createRegistry(apps: AppDef[]): AppRegistry {
  const ids = new Set<string>();
  const claimedKinds = new Map<string, string>();
  let indexId: string | null = null;

  for (const app of apps) {
    if (ids.has(app.id)) {
      throw new Error(`duplicate app id "${app.id}" in registry`);
    }
    ids.add(app.id);

    if (app.index) {
      if (indexId !== null) {
        throw new Error(
          `multiple index apps in registry: "${indexId}" and "${app.id}"`,
        );
      }
      indexId = app.id;
    }

    for (const kind of app.ownsSelectionKinds ?? []) {
      const previous = claimedKinds.get(kind);
      if (previous) {
        throw new Error(
          `selection kind "${kind}" already claimed by "${previous}"; cannot also be claimed by "${app.id}"`,
        );
      }
      claimedKinds.set(kind, app.id);
    }
  }

  return apps;
}

export function resolveAppForSelection(
  registry: AppRegistry,
  kind: string,
): AppDef | undefined {
  return registry.find((app) =>
    app.ownsSelectionKinds?.includes(kind),
  );
}

// Live registry — populated phase-by-phase. Wall added in P2, Job Pipeline in P3, Tasks in P4.
export const appRegistry: AppRegistry = createRegistry([
  wallV2AppDef,
  tasksAppDef,
  homeAppDef,
  mealsAppDef,
  settingsAppDef,
  historyAppDef,
  listsAppDef,
  contactsAppDef,
  documentsAppDef,
  loginsAppDef,
  notesAppDef,
  discussionsAppDef,
  routinesAppDef,
  // medsAppDef — Health (medications + symptoms) is WITHHELD, not deleted.
  // The /meds route (redirected in main.tsx) and this registry entry are the
  // seams that hide it; src/apps/meds/ and its hooks still build. Withheld
  // because only finished work should be reachable: deletes on medications/
  // medication_logs/symptoms/symptom_logs are silently never delivered by
  // realtime (those tables are published but still on default REPLICA
  // IDENTITY, so Postgres can't evaluate RLS against the old row).
  // projectsAppDef — Projects is HIDDEN (2026-09-02): the noun read as GTD
  // jargon and confused the household-OS pitch. The UI goes, the model stays:
  // the projects table, useProjects, types/project.ts and src/apps/projects/
  // are untouched. The seams that hide it are this registry entry and the
  // /projects route (redirected in main.tsx).
  goalsAppDef,
  monthPlanAppDef,
  seasonPlanAppDef,
  yearPlanAppDef,
  guideAppDef,
  familyAppDef,
  overviewAppDef,
  choicesAppDef,
  schoolDigestAppDef,
]);
