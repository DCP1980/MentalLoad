import { sql } from "./db";
import type { Household, OwnerId, WeekBoard, WeekItem } from "./types";
import { currentWeekStart, formatWeekRange } from "./week";

type HouseholdRow = {
  person_a_name: string;
  person_b_name: string;
};

type ItemRow = {
  id: string | number | bigint;
  title: string;
  owner: OwnerId;
  done: boolean;
};

const TITLE_MAX = 120;
const NAME_MAX = 40;

export function cleanTitle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const title = value.trim().replace(/\s+/g, " ");
  if (title.length === 0 || title.length > TITLE_MAX) return null;
  return title;
}

export function cleanName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length === 0 || name.length > NAME_MAX) return null;
  return name;
}

export function parseOwner(value: unknown): OwnerId | null {
  return value === "a" || value === "b" ? value : null;
}

export function parseId(value: unknown): string | null {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return String(value);
  }
  if (typeof value === "string" && /^[1-9][0-9]*$/.test(value)) {
    return value;
  }
  return null;
}

function mapItem(row: ItemRow): WeekItem {
  return {
    id: String(row.id),
    title: row.title,
    owner: row.owner,
    done: row.done,
  };
}

export async function getHousehold(): Promise<Household> {
  const rows = await sql<HouseholdRow>(
    "select person_a_name, person_b_name from household where id = 1",
  );
  const row = rows[0];
  if (!row) {
    await sql(
      "insert into household (id, person_a_name, person_b_name) values (1, 'Dave', '') on conflict (id) do nothing",
    );
    return { personAName: "Dave", personBName: "" };
  }
  return { personAName: row.person_a_name, personBName: row.person_b_name };
}

export async function updateHousehold(personAName: string, personBName: string): Promise<Household> {
  const rows = await sql<HouseholdRow>(
    `update household
     set person_a_name = $1, person_b_name = $2, updated_at = now()
     where id = 1
     returning person_a_name, person_b_name`,
    [personAName, personBName],
  );
  const row = rows[0];
  if (!row) {
    throw new Error("household row missing");
  }
  return { personAName: row.person_a_name, personBName: row.person_b_name };
}

export async function getWeekBoard(): Promise<WeekBoard> {
  const weekStart = currentWeekStart();
  const household = await getHousehold();
  const rows = await sql<ItemRow>(
    `select id, title, owner, done
     from week_items
     where week_start = $1
     order by done asc, created_at asc, id asc`,
    [weekStart],
  );
  return {
    weekStart,
    weekLabel: formatWeekRange(weekStart),
    household,
    items: rows.map(mapItem),
  };
}

export async function createItem(title: string, owner: OwnerId): Promise<WeekItem> {
  const weekStart = currentWeekStart();
  const rows = await sql<ItemRow>(
    `insert into week_items (week_start, title, owner)
     values ($1, $2, $3)
     returning id, title, owner, done`,
    [weekStart, title, owner],
  );
  return mapItem(rows[0]);
}

export async function updateItem(
  id: string,
  patch: { title?: string; owner?: OwnerId; done?: boolean },
): Promise<WeekItem | null> {
  const current = await sql<ItemRow>(
    "select id, title, owner, done from week_items where id = $1",
    [id],
  );
  const row = current[0];
  if (!row) return null;

  const title = patch.title ?? row.title;
  const owner = patch.owner ?? row.owner;
  const done = patch.done ?? row.done;

  const updated = await sql<ItemRow>(
    `update week_items
     set title = $2, owner = $3, done = $4, updated_at = now()
     where id = $1
     returning id, title, owner, done`,
    [id, title, owner, done],
  );
  return updated[0] ? mapItem(updated[0]) : null;
}

export async function deleteItem(id: string): Promise<boolean> {
  const rows = await sql<{ id: string | number | bigint }>(
    "delete from week_items where id = $1 returning id",
    [id],
  );
  return rows.length > 0;
}
