// Actions for this artifact. One file, one exported `Actions` map.
//
// The app stores Oura preventive health reports as dated snapshots. It
// never calls Oura itself: Muse refreshes it by pulling fresh data
// through the Oura connector, running the report generator, and calling
// `addSnapshot` with the new report payload — the same shape the seed
// snapshot uses (see ./report-schema.ts and ./seed-data.ts).
//
// Access: these reports are the owner's private health data, so every
// action is owner-only by default — even if the Space is shared with
// collaborators, they cannot list, read, add, or replace snapshots.
// The one configurable exception is `importSnapshotFromFile`: the owner
// may allowlist specific collaborators' Muse IDs below to run snapshot
// import (e.g. a beta tester refreshing from a file already on the
// owner's disk). Import returns only window metadata; the read actions
// stay owner-only, so an allowlisted collaborator still cannot read
// any report back. The allowlist ships empty.

import {
  defineAction,
  z,
  type ActionsModule,
  type Ctx,
} from "@hatch/space-sdk";
import { Privileged } from "@space/privileged";
import { desc, eq } from "drizzle-orm";
import * as schema from "./schema";
import { reportPayloadSchema, type ReportPayload } from "./report-schema";
import { SEED_SNAPSHOT } from "./seed-data";

const snapshotMeta = z.object({
  id: z.number(),
  windowStart: z.string(),
  windowEnd: z.string(),
  generatedLabel: z.string(),
});

const snapshotFull = snapshotMeta.extend({ payload: reportPayloadSchema });

function parsePayload(raw: string): ReportPayload {
  return reportPayloadSchema.parse(JSON.parse(raw) as unknown);
}

// Verified Muse IDs of collaborators the owner has allowed to run the
// snapshot-import action (see header comment). Empty by default: add an
// ID here only as a deliberate owner choice. No other action is open to
// allowlisted collaborators, and no report data is readable by them.
const SNAPSHOT_IMPORT_COLLABORATOR_MUSE_IDS: readonly string[] = [];

function isOwner(ctx: Ctx): boolean {
  return ctx.viewer?.isOwner === true;
}

function requireOwner(ctx: Ctx, action: string): void {
  if (!isOwner(ctx)) {
    throw new Error(`${action}: only the owner can do this`);
  }
}

function canImportSnapshot(ctx: Ctx): boolean {
  const viewer = ctx.viewer;
  if (!viewer) return false;
  if (viewer.isOwner) return true;
  // An allowlisted collaborator, either using the Space from their own
  // Muse (peer viewer) or having the owner's Muse act on their behalf.
  if (viewer.source === "peer") {
    return SNAPSHOT_IMPORT_COLLABORATOR_MUSE_IDS.includes(viewer.museId);
  }
  if (viewer.source === "local") {
    const onBehalfOf = viewer.onBehalfOf?.museId;
    return (
      onBehalfOf !== undefined &&
      SNAPSHOT_IMPORT_COLLABORATOR_MUSE_IDS.includes(onBehalfOf)
    );
  }
  return false;
}

export const Actions = {
  listSnapshots: defineAction({
    description:
      "Lists all stored report snapshots (data window + generation date), newest data window first.",
    request: z.object({}),
    response: z.object({ snapshots: z.array(snapshotMeta) }),
    async handler(ctx) {
      // Owner-only: non-owners get an empty list, never report metadata.
      if (!isOwner(ctx)) return { snapshots: [] };
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select({
          id: schema.snapshots.id,
          windowStart: schema.snapshots.windowStart,
          windowEnd: schema.snapshots.windowEnd,
          generatedLabel: schema.snapshots.generatedLabel,
        })
        .from(schema.snapshots)
        .orderBy(desc(schema.snapshots.windowEnd), desc(schema.snapshots.id));
      return { snapshots: rows };
    },
  }),

  getSnapshot: defineAction({
    description:
      "Returns one report snapshot with its full payload (comparison table, bands, notes, chart series, recommendations).",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ snapshot: snapshotFull.nullable() }),
    async handler(ctx, args) {
      // Owner-only: non-owners get null, never a report payload.
      if (!isOwner(ctx)) return { snapshot: null };
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.snapshots)
        .where(eq(schema.snapshots.id, args.id))
        .limit(1);
      const row = rows[0];
      if (!row) return { snapshot: null };
      return {
        snapshot: {
          id: row.id,
          windowStart: row.windowStart,
          windowEnd: row.windowEnd,
          generatedLabel: row.generatedLabel,
          payload: parsePayload(row.payload),
        },
      };
    },
  }),

  addSnapshot: defineAction({
    description:
      "Adds a new report snapshot from a generated report payload. If a snapshot for the same data window already exists, it is replaced. This is the refresh path Muse uses after generating a fresh report.",
    request: z.object({
      windowStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      windowEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      generatedLabel: z.string().min(1).max(40),
      payload: reportPayloadSchema,
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      // Owner-only: only the owner (or their scheduled daily refresh,
      // which runs as the owner) may write or replace a snapshot.
      requireOwner(ctx, "addSnapshot");
      const db = ctx.db<typeof schema>();
      const payloadJson = JSON.stringify(args.payload);
      // Dedupe on the exact data window: a re-generated report for the
      // same window replaces the old snapshot instead of duplicating it.
      const all = await db
        .select({
          id: schema.snapshots.id,
          windowStart: schema.snapshots.windowStart,
          windowEnd: schema.snapshots.windowEnd,
        })
        .from(schema.snapshots);
      const dupe = all.find(
        (r) => r.windowStart === args.windowStart && r.windowEnd === args.windowEnd,
      );
      if (dupe) {
        await db
          .update(schema.snapshots)
          .set({
            generatedLabel: args.generatedLabel,
            payload: payloadJson,
          })
          .where(eq(schema.snapshots.id, dupe.id));
        ctx.invalidateQueries();
        return { id: dupe.id };
      }
      const result = await db
        .insert(schema.snapshots)
        .values({
          windowStart: args.windowStart,
          windowEnd: args.windowEnd,
          generatedLabel: args.generatedLabel,
          payload: payloadJson,
        })
        .returning({ id: schema.snapshots.id });
      const inserted = result[0];
      if (!inserted) throw new Error("addSnapshot: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  importSnapshotFromFile: defineAction({
    description:
      "Imports a report snapshot from a snapshot JSON file on local disk (under /home/hatch/workspace/oura-report/), so a refresh does not have to pass the whole payload as action arguments. Same dedupe rule as addSnapshot: an existing snapshot for the same data window is replaced.",
    request: z.object({ path: z.string().min(1) }),
    response: z.object({
      id: z.number(),
      windowStart: z.string(),
      windowEnd: z.string(),
      generatedLabel: z.string(),
    }),
    privileged: [Privileged.readSnapshotFile],
    async handler(ctx, args) {
      // Owner, plus any collaborator the owner explicitly allowlisted
      // for snapshot import. Checked before any privileged file read.
      if (!canImportSnapshot(ctx)) {
        throw new Error(
          "importSnapshotFromFile: only the owner can do this",
        );
      }
      // Only snapshot JSON files in the report workspace may be imported:
      // an absolute path under /home/hatch/workspace/oura-report/ ending in
      // .json, with no parent-directory segments escaping that folder.
      const SNAPSHOT_DIR = "/home/hatch/workspace/oura-report/";
      if (
        !args.path.startsWith(SNAPSHOT_DIR) ||
        !args.path.endsWith(".json") ||
        args.path.split("/").includes("..")
      ) {
        throw new Error(
          "importSnapshotFromFile: path must be a .json file under /home/hatch/workspace/oura-report/",
        );
      }
      const { contents } = await ctx.executePrivileged(
        Privileged.readSnapshotFile,
        { path: args.path },
      );
      let raw: unknown;
      try {
        raw = JSON.parse(contents) as unknown;
      } catch {
        throw new Error(
          `importSnapshotFromFile: ${args.path} does not contain valid JSON`,
        );
      }
      const file = z
        .object({
          windowStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          windowEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          generatedLabel: z.string().min(1).max(40),
          payload: reportPayloadSchema,
        })
        .parse(raw);
      const db = ctx.db<typeof schema>();
      const payloadJson = JSON.stringify(file.payload);
      // Same dedupe rule as addSnapshot: a snapshot for the same data
      // window is replaced instead of duplicated.
      const all = await db
        .select({
          id: schema.snapshots.id,
          windowStart: schema.snapshots.windowStart,
          windowEnd: schema.snapshots.windowEnd,
        })
        .from(schema.snapshots);
      const dupe = all.find(
        (r) =>
          r.windowStart === file.windowStart && r.windowEnd === file.windowEnd,
      );
      if (dupe) {
        await db
          .update(schema.snapshots)
          .set({
            generatedLabel: file.generatedLabel,
            payload: payloadJson,
          })
          .where(eq(schema.snapshots.id, dupe.id));
        ctx.invalidateQueries();
        return {
          id: dupe.id,
          windowStart: file.windowStart,
          windowEnd: file.windowEnd,
          generatedLabel: file.generatedLabel,
        };
      }
      const result = await db
        .insert(schema.snapshots)
        .values({
          windowStart: file.windowStart,
          windowEnd: file.windowEnd,
          generatedLabel: file.generatedLabel,
          payload: payloadJson,
        })
        .returning({ id: schema.snapshots.id });
      const inserted = result[0];
      if (!inserted) throw new Error("importSnapshotFromFile: insert returned no rows");
      ctx.invalidateQueries();
      return {
        id: inserted.id,
        windowStart: file.windowStart,
        windowEnd: file.windowEnd,
        generatedLabel: file.generatedLabel,
      };
    },
  }),

  seedSnapshot: defineAction({
    description:
      "Seeds the bundled first report snapshot, but only when no snapshots exist yet. Safe to call repeatedly; never overwrites stored reports.",
    request: z.object({}),
    response: z.object({ seeded: z.boolean(), id: z.number().nullable() }),
    async handler(ctx) {
      requireOwner(ctx, "seedSnapshot");
      const db = ctx.db<typeof schema>();
      const existing = await db
        .select({ id: schema.snapshots.id })
        .from(schema.snapshots)
        .limit(1);
      if (existing.length > 0) return { seeded: false, id: null };
      const result = await db
        .insert(schema.snapshots)
        .values({
          windowStart: SEED_SNAPSHOT.windowStart,
          windowEnd: SEED_SNAPSHOT.windowEnd,
          generatedLabel: SEED_SNAPSHOT.generatedLabel,
          payload: JSON.stringify(SEED_SNAPSHOT.payload),
        })
        .returning({ id: schema.snapshots.id });
      const inserted = result[0];
      if (!inserted) throw new Error("seedSnapshot: insert returned no rows");
      ctx.invalidateQueries();
      return { seeded: true, id: inserted.id };
    },
  }),
} satisfies ActionsModule;
