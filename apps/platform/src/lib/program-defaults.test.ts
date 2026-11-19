import { expect, it } from "vitest";

import { DEFAULT_PROGRAM_SETTINGS as backend } from "@amaxa/backend/programFields";

import { DEFAULT_PROGRAM_SETTINGS } from "./program-defaults";

it("matches the backend's program defaults", () => {
  expect(DEFAULT_PROGRAM_SETTINGS).toEqual(backend);
});
