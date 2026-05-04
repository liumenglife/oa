import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const seedPath = new URL("./seed.sql", import.meta.url);

describe("supabase seed", () => {
  it("seeds Auth users with the local GoTrue instance id", async () => {
    const seedSql = await readFile(seedPath, "utf8");

    expect(seedSql).toMatch(/insert into auth\.users \([\s\S]*?instance_id[\s\S]*?\) values/);

    const expectedUsers = [
      "employee@example.com",
      "manager@example.com",
      "admin@example.com",
    ] as const;

    for (const email of expectedUsers) {
      expect(seedSql).toMatch(new RegExp("'00000000-0000-0000-0000-000000000000',\\s*'authenticated',\\s*'authenticated',\\s*'" + email + "'"));
    }
  });

  it("seeds Auth string fields that GoTrue scans as empty strings without phone", async () => {
    const seedSql = await readFile(seedPath, "utf8");
    const authUsersInsert = seedSql.match(/insert into auth\.users \(([\s\S]*?)\) values/);

    expect(authUsersInsert).not.toBeNull();

    const columns = authUsersInsert![1]
      .split(",")
      .map((column) => column.trim())
      .filter(Boolean);

    expect(columns).toEqual(
      expect.arrayContaining([
        "confirmation_token",
        "recovery_token",
        "email_change",
        "email_change_token_new",
        "email_change_token_current",
        "phone_change",
        "phone_change_token",
        "reauthentication_token",
      ]),
    );

    expect(columns).not.toContain("phone");
  });

  it("seeds email identities for local Supabase Auth password login", async () => {
    const seedSql = await readFile(seedPath, "utf8");

    expect(seedSql).toContain("insert into auth.identities");
    expect(seedSql).toContain("on conflict (provider_id, provider) do nothing");

    const expectedIdentities = [
      ["00000000-0000-0000-0000-000000000001", "employee@example.com"],
      ["00000000-0000-0000-0000-000000000002", "manager@example.com"],
      ["00000000-0000-0000-0000-000000000003", "admin@example.com"],
    ] as const;

    for (const [userId, email] of expectedIdentities) {
      expect(seedSql).toMatch(new RegExp(`'${userId}',\\s*'${userId}',\\s*'\\{\"sub\":\"${userId}\",\"email\":\"${email}\",\"email_verified\":false,\"phone_verified\":false\\}'::jsonb,\\s*'email'`));
      expect(seedSql).toContain(`'{"sub":"${userId}","email":"${email}","email_verified":false,"phone_verified":false}'::jsonb`);
    }
  });

  it("seeds the default document template with the API business key", async () => {
    const seedSql = await readFile(seedPath, "utf8");

    expect(seedSql).toContain("'general_document'");
    expect(seedSql).not.toContain("'general_oa_document'");
  });
});
