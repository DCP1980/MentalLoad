import { sql } from "./db";
import type { Household, OwnerId, WeekBoard, WeekItem } from "./types";
import { currentWeekStart, formatWeekRange, isDateInWeek, perthToday } from "./week";

type HouseholdRow = {
  person_a_name: string;
  person_b_name: string;
};

type ItemRow = {
  id: string | number | bigint;
  title: string;
  owner: OwnerId | null;
  done: boolean;
  item_date: string | Date | null;
  week_start: string | Date;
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

export function parseOptionalOwner(value: unknown): OwnerId | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  return parseOwner(value) ?? undefined;
}

export function parseOptionalDate(
  value: unknown,
  options?: { allowDate?: string | null; allowAnyValidDate?: boolean },
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return undefined;
  }
  const [year, month, day] = value.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return undefined;
  }
  if (options?.allowDate && value === options.allowDate) {
    return value;
  }
  if (options?.allowAnyValidDate) {
    return value;
  }
  if (!isDateInWeek(value, currentWeekStart())) {
    return undefined;
  }
  return value;
}

function mapDate(value: string | Date | null): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value.slice(0, 10);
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

function mapItem(row: ItemRow, weekStart: string, today: string): WeekItem {
  const date = mapDate(row.item_date);
  const itemWeekStart = mapDate(row.week_start) ?? weekStart;
  return {
    id: String(row.id),
    title: row.title,
    owner: row.owner,
    done: row.done,
    date,
    carriedOver: itemWeekStart < weekStart,
    overdue: Boolean(date && date < today && !row.done),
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

export async function getItem(id: string): Promise<WeekItem | null> {
  const weekStart = currentWeekStart();
  const today = perthToday();
  const rows = await sql<ItemRow>(
    "select id, title, owner, done, item_date, week_start from week_items where id = $1",
    [id],
  );
  return rows[0] ? mapItem(rows[0], weekStart, today) : null;
}

export async function getWeekBoard(): Promise<WeekBoard> {
  const weekStart = currentWeekStart();
  const today = perthToday();
  const household = await getHousehold();
  const rows = await sql<ItemRow>(
    `select id, title, owner, done, item_date, week_start
     from week_items
     where week_start = $1
        or (week_start < $1 and done = false)
     order by done asc, item_date asc nulls last, created_at asc, id asc`,
    [weekStart],
  );
  const pending = await sql<{ count: string | number }>(
    "select count(*)::int as count from intake_proposals where status = 'pending'",
  );
  return {
    weekStart,
    weekLabel: formatWeekRange(weekStart),
    household,
    items: rows.map((row) => mapItem(row, weekStart, today)),
    pendingMailCount: Number(pending[0]?.count ?? 0),
  };
}

export async function createItem(
  title: string,
  owner: OwnerId | null,
  date: string | null,
): Promise<WeekItem> {
  const weekStart = currentWeekStart();
  const today = perthToday();
  const rows = await sql<ItemRow>(
    `insert into week_items (week_start, title, owner, item_date)
     values ($1, $2, $3, $4)
     returning id, title, owner, done, item_date, week_start`,
    [weekStart, title, owner, date],
  );
  return mapItem(rows[0], weekStart, today);
}

export async function updateItem(
  id: string,
  patch: { title?: string; owner?: OwnerId | null; done?: boolean; date?: string | null },
): Promise<WeekItem | null> {
  const current = await sql<ItemRow>(
    "select id, title, owner, done, item_date, week_start from week_items where id = $1",
    [id],
  );
  const row = current[0];
  if (!row) return null;

  const title = patch.title ?? row.title;
  const owner = patch.owner === undefined ? row.owner : patch.owner;
  const done = patch.done ?? row.done;
  const date = patch.date === undefined ? mapDate(row.item_date) : patch.date;

  const updated = await sql<ItemRow>(
    `update week_items
     set title = $2, owner = $3, done = $4, item_date = $5, updated_at = now()
     where id = $1
     returning id, title, owner, done, item_date, week_start`,
    [id, title, owner, done, date],
  );
  return updated[0] ? mapItem(updated[0], currentWeekStart(), perthToday()) : null;
}

export async function deleteItem(id: string): Promise<boolean> {
  const rows = await sql<{ id: string | number | bigint }>(
    "delete from week_items where id = $1 returning id",
    [id],
  );
  return rows.length > 0;
}
