export type OwnerId = "a" | "b";

export type Household = {
  personAName: string;
  personBName: string;
};

export type WeekItem = {
  id: string;
  title: string;
  owner: OwnerId;
  done: boolean;
  date: string | null;
};

export type WeekBoard = {
  weekStart: string;
  weekLabel: string;
  household: Household;
  items: WeekItem[];
};
