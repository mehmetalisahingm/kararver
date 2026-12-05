// scripts/launch-content.mjs için tipler (API testi bu modülü TypeScript'ten içe aktarır).
export type LaunchPoll = {
  id: string;
  title: string;
  description: string;
  categorySlug: string;
  matrixCategory: string;
  categoryNote?: string;
  durationHours: number;
  options: string[];
  editorialRisk: string;
};
export type LaunchPack = { pack: string; source: string; rules: Record<string, string>; polls: LaunchPoll[] };
export type PollRequest = { kind: "POLL"; title: string; description: string; categoryId: string; durationHours: number; options: { label: string }[] };
export type Plan = { missing: string[]; rows: { id: string; action: "create" | "skip"; request: PollRequest }[] };
export type ApplyResult =
  | { id: string; result: "CREATED"; pollId: string; publicId: string; status: string }
  | { id: string; result: "SKIPPED_EXISTING" }
  | { id: string; result: "FAILED"; status: number; code: string | null };

export const PACK_URL: URL;
export const EXPECTED_COUNT: number;
export function loadPack(url?: URL): LaunchPack;
export function seedCategories(sql?: string): Map<string, string>;
export function toRequest(poll: LaunchPoll, categoryId: string): PollRequest;
export function validatePack(pack: LaunchPack, categories?: Map<string, string>): string[];
export function planPublish(pack: LaunchPack, options: { categoryIdBySlug: Map<string, string>; existingTitles?: string[] }): Plan;
export function checkTarget(name: string, value: string, allowed: readonly string[]): string;
export function applyPlan(
  plan: Plan,
  options: { api: string; web: string; cookie: string | undefined; fetchImpl?: (url: string, init: RequestInit) => Promise<Response>; pack?: string },
): Promise<{ ok: boolean; results: ApplyResult[] }>;
