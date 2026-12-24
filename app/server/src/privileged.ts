// Host-side privileged functions for this artifact.
//
// Action code runs in a portable sandbox and must not import Node/Bun host
// modules, so the one host capability this app needs — reading a snapshot
// JSON file from the local disk — lives here. The build extracts the
// `definePrivilegedContracts` call below into
// `server/.generated/privileged.contract.ts`; actions import the descriptor
// from `@space/privileged`, declare it on the action, and call
// `ctx.executePrivileged(...)`, and the daemon runs the matching handler
// from this file on the host, where `node:fs` can read the file.
//
// Keep the contract spec self-contained (only `z` schema expressions and
// literals): it is copied verbatim into the generated descriptor module,
// which imports only `definePrivilegedContracts` and `z`.

import { readFile } from "node:fs/promises";
import {
  definePrivilegedContracts,
  definePrivilegedHandlers,
  z,
} from "@hatch/space-sdk";

export const Privileged = definePrivilegedContracts({
  readSnapshotFile: {
    request: z.object({ path: z.string() }),
    response: z.object({ contents: z.string() }),
  },
});

export const PrivilegedHandlers = definePrivilegedHandlers(Privileged, {
  readSnapshotFile: async ({ path }) => {
    const contents = await readFile(path, "utf8");
    return { contents };
  },
});
