import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { loadAcademicState } from "./persistence";
import { academicReducer, initialAcademicState } from "./state";
import type { AcademicState } from "./state";

const base: AcademicState = { ...initialAcademicState };

describe("academicReducer optativas", () => {
  it("keeps slot progress when the chosen optativa changes", () => {
    let state: AcademicState = { ...base, concluidas: [-1] };
    state = academicReducer(state, { type: "CHOOSE_OPTATIVA", slotId: -1, itemId: 7 });
    state = academicReducer(state, { type: "CHOOSE_OPTATIVA", slotId: -1, itemId: 8 });
    assert.deepEqual(state.concluidas, [-1]);
    assert.deepEqual(state.optativas, { "-1": 8 });
  });

  it("clears slot progress with the choice", () => {
    const state = academicReducer(
      { ...base, concluidas: [-1, 3], cursando: [-1], optativas: { "-1": 7 } },
      { type: "CLEAR_OPTATIVA", slotId: -1 }
    );
    assert.deepEqual(state.optativas, {});
    assert.deepEqual(state.concluidas, [3]);
    assert.deepEqual(state.cursando, []);
  });

  it("drops progress of slots without a choice on hydrate", () => {
    const state = academicReducer(base, {
      type: "HYDRATE",
      state: { ...base, concluidas: [3, -2], optativas: {} }
    });
    assert.deepEqual(state.concluidas, [3]);
  });

  it("hydrates states saved before optativas existed", () => {
    const legacy = { ...base } as Partial<AcademicState>;
    delete legacy.optativas;
    const state = academicReducer(base, { type: "HYDRATE", state: legacy as AcademicState });
    assert.deepEqual(state.optativas, {});
  });
});

describe("loadAcademicState", () => {
  const g = globalThis as unknown as Record<string, unknown>;

  afterEach(() => {
    delete g.window;
    delete g.localStorage;
  });

  function stubStorage(value: unknown): void {
    g.window = globalThis;
    g.localStorage = { getItem: () => JSON.stringify(value) };
  }

  it("accepts saved state without optativas", () => {
    const legacy: Partial<AcademicState> = { ...base };
    delete legacy.optativas;
    stubStorage(legacy);
    assert.deepEqual(loadAcademicState()?.optativas, {});
  });

  it("rejects optativas that is not an object of numbers", () => {
    stubStorage({ ...base, optativas: { "-1": "x" } });
    assert.equal(loadAcademicState(), null);
  });
});
