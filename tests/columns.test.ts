import { describe, expect, it } from "vitest";
import { masonry } from "../src/lib/masonry";

describe("masonry", () => {
  it("puts each card under the shortest column, keeping reading order", () => {
    // Un long compte, un petit, puis un moyen : le moyen va sous le petit, pas sous le long.
    expect(masonry([1200, 80, 200])).toEqual([0, 1, 1]);
    expect(masonry([100, 100, 100, 100])).toEqual([0, 1, 0, 1]);
    expect(masonry([])).toEqual([]);
  });
});
