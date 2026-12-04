// Database tests for Double Play. Like the other play tests, they run against a
// real Postgres when TEST_DATABASE_URL is set, and are skipped otherwise.
import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import { categoryPlayerIds, dailyCategory, fitsCategory } from "./double-category";
import {
  createDoubleGame,
  DoubleError,
  getDoubleGame,
  joinDoubleGame,
  listDoubleGames,
  pickDouble,
  rematchDoubleGame,
} from "./double-games";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("Double Play games (Postgres)", () => {
  let db: pg.Pool;
  const D = "2026-12-03";
  const A = "00000000-0000-4000-8000-00000000000a";
  const B = "00000000-0000-4000-8000-00000000000b";
  const C = "00000000-0000-4000-8000-00000000000c";
  // Two players who fit the day's category, and one who doesn't (if any).
  const fits = categoryPlayerIds(dailyCategory(D));
  const [P1, P2, P3] = fits;
  const outside = ["jeterde01", "troutmi01", "ohtansh01", "ruthba01"].find((id) => !fitsCategory(id, dailyCategory(D)));

  beforeAll(async () => {
    execFileSync("node", ["scripts/migrate.mjs"], { env: { ...process.env, DATABASE_URL: url } });
    db = new pg.Pool({ connectionString: url });
  });
  beforeEach(async () => {
    await db.query("TRUNCATE double_picks, double_games, players CASCADE");
  });
  afterAll(async () => {
    await db?.end();
  });

  async function started() {
    const code = await createDoubleGame(db, A, "Ann", D);
    await joinDoubleGame(db, code, B, "Ben");
    return code;
  }

  it("lets one friend join, then nobody else", async () => {
    const code = await createDoubleGame(db, A, "Ann", D);
    expect((await getDoubleGame(db, code, A))!.status).toBe("waiting");
    const view = await joinDoubleGame(db, code, B, "Ben");
    expect(view).toMatchObject({ status: "active", seat: "guest", hostName: "Ann", guestName: "Ben", inning: 1 });
    // Joining again is a no-op; a third person is turned away.
    expect((await joinDoubleGame(db, code, B, "Ben")).seat).toBe("guest");
    await expect(joinDoubleGame(db, code, C, "Cal")).rejects.toThrow(DoubleError);
  });

  it("hides a pick until both are in, then reveals and moves on", async () => {
    const code = await started();
    const afterA = await pickDouble(db, code, A, P1);
    expect(afterA.current).toEqual({ hostLocked: true, guestLocked: false, mine: { id: P1, name: expect.any(String) } });
    // Ben sees that Ann locked in, never who she picked.
    const benView = await getDoubleGame(db, code, B);
    expect(benView!.current).toEqual({ hostLocked: true, guestLocked: false, mine: null });
    expect(JSON.stringify(benView)).not.toContain(P1);
    const afterB = await pickDouble(db, code, B, P2);
    expect(afterB.status).toBe("active");
    expect(afterB.inning).toBe(2);
    expect(afterB.innings).toHaveLength(1);
    expect(afterB.innings[0].host.id).toBe(P1);
    expect(afterB.innings[0].guest.id).toBe(P2);
  });

  it("enforces one pick per inning, no repeats and the inning-1 category", async () => {
    const code = await started();
    if (outside) await expect(pickDouble(db, code, A, outside)).rejects.toThrow(/category/);
    await pickDouble(db, code, A, P1);
    await expect(pickDouble(db, code, A, P2)).rejects.toThrow(/already locked in/);
    await pickDouble(db, code, B, P2);
    // Inning 2: anyone goes, but not P1 or P2.
    await expect(pickDouble(db, code, A, P2)).rejects.toThrow(/already been named/);
    await expect(pickDouble(db, code, C, P3)).rejects.toThrow(/not in this game/);
    if (outside) await pickDouble(db, code, A, outside); // outside the category is fine now
  });

  it("ends on a match and starts rematches against the same friend", async () => {
    const code = await started();
    await pickDouble(db, code, A, P1);
    await pickDouble(db, code, B, P2);
    await pickDouble(db, code, A, P3);
    const done = await pickDouble(db, code, B, P3);
    expect(done.status).toBe("matched");
    expect(done.innings).toHaveLength(2);
    expect(done.current).toBeNull();
    await expect(pickDouble(db, code, A, fits[3])).rejects.toThrow(/over/);

    const next = await rematchDoubleGame(db, code, B, D);
    const view = await getDoubleGame(db, next, B);
    expect(view).toMatchObject({ status: "active", seat: "host", hostName: "Ben", guestName: "Ann", inning: 1 });
    const list = await listDoubleGames(db, A);
    expect(list.map((g) => g.code)).toEqual([next, code]);
    expect(list[0]).toMatchObject({ opponent: "Ben", yourTurn: true });
  });

  it("resolves two picks landing at once exactly once", async () => {
    const code = await started();
    const [a, b] = await Promise.all([pickDouble(db, code, A, P1), pickDouble(db, code, B, P2)]);
    const last = a.innings.length ? a : b;
    expect(last.inning).toBe(2);
    expect((await getDoubleGame(db, code, A))!.inning).toBe(2);
  });

  it("ends with no match after nine innings", async () => {
    const code = await started();
    for (let i = 0; i < 9; i++) {
      await pickDouble(db, code, A, fits[2 * i]);
      await pickDouble(db, code, B, fits[2 * i + 1]);
    }
    const view = await getDoubleGame(db, code, A);
    expect(view).toMatchObject({ status: "no_match", inning: 9 });
    expect(view!.innings).toHaveLength(9);
    await expect(pickDouble(db, code, A, fits[18])).rejects.toThrow(/over/);
  });
});
