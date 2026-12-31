/**
 * Draft rulesets (PRD D5). Every ruleset declares its full action sequence —
 * the engine never assumes a fixed order without an explicit configuration.
 *
 * Standard tournament sequence used across formats:
 *   BAN1: B R B R B R (6) · PICK1: B R R B (4) · BAN2: R B R B (4) · PICK2: B R R B B R (6)
 * = 10 bans + 10 picks = 20 ordered slots per game.
 */
import type { DraftActionType, DraftPhase, DraftRuleset, DraftRulesetAction, FearlessMode, RestrictionsReset, RestrictionScope, SeriesFormat, Side } from "@/domain/types";
import { ERRORS } from "@/domain/errors";

type Slot = { type: "ban" | "pick"; side: "BLUE" | "RED"; phase: DraftPhase };

export const STANDARD_SLOTS: Slot[] = [
  { type: "ban", side: "BLUE", phase: "BAN_PHASE_1" },
  { type: "ban", side: "RED", phase: "BAN_PHASE_1" },
  { type: "ban", side: "BLUE", phase: "BAN_PHASE_1" },
  { type: "ban", side: "RED", phase: "BAN_PHASE_1" },
  { type: "ban", side: "BLUE", phase: "BAN_PHASE_1" },
  { type: "ban", side: "RED", phase: "BAN_PHASE_1" },
  { type: "pick", side: "BLUE", phase: "PICK_PHASE_1" },
  { type: "pick", side: "RED", phase: "PICK_PHASE_1" },
  { type: "pick", side: "RED", phase: "PICK_PHASE_1" },
  { type: "pick", side: "BLUE", phase: "PICK_PHASE_1" },
  { type: "ban", side: "RED", phase: "BAN_PHASE_2" },
  { type: "ban", side: "BLUE", phase: "BAN_PHASE_2" },
  { type: "ban", side: "RED", phase: "BAN_PHASE_2" },
  { type: "ban", side: "BLUE", phase: "BAN_PHASE_2" },
  { type: "pick", side: "BLUE", phase: "PICK_PHASE_2" },
  { type: "pick", side: "RED", phase: "PICK_PHASE_2" },
  { type: "pick", side: "RED", phase: "PICK_PHASE_2" },
  { type: "pick", side: "BLUE", phase: "PICK_PHASE_2" },
  { type: "pick", side: "BLUE", phase: "PICK_PHASE_2" },
  { type: "pick", side: "RED", phase: "PICK_PHASE_2" },
];

export const STANDARD_SEQUENCE: DraftRulesetAction[] = STANDARD_SLOTS.map((s, i) => ({ order: i + 1, ...s }));

const CUSTOM_ACTION_PHASES: readonly DraftPhase[] = ["BAN_PHASE_1", "PICK_PHASE_1", "BAN_PHASE_2", "PICK_PHASE_2"];
const CUSTOM_ACTION_TYPES: readonly DraftActionType[] = ["ban", "pick"];
const CUSTOM_SIDES: readonly Side[] = ["BLUE", "RED"];

const FEARLESS_LABEL: Record<FearlessMode, string> = {
  none: "Standard draft — champions re-available every game",
  hard: "Hard/Full Fearless — champions picked by either team are locked for both teams in later games",
  soft: "Soft Fearless — a team cannot re-pick its own earlier picks; opponent picks stay available",
};

export function buildRuleset(
  id: string,
  format: SeriesFormat,
  mode: FearlessMode,
  scope: RestrictionScope,
  sequence: DraftRulesetAction[] = STANDARD_SEQUENCE,
): DraftRuleset {
  return {
    id,
    name: `${mode === "none" ? "Standard" : mode === "hard" ? "Hard Fearless" : "Soft Fearless"} · ${format}`,
    description: `${FEARLESS_LABEL[mode]}${mode !== "none" ? ` (scope: ${scope === "both" ? "both teams" : "own picks only"})` : ""}. Tournament sequence: 10 bans / 10 picks.`,
    format,
    mode,
    restrictionsScope: scope,
    restrictPicks: true,
    restrictBans: false,
    restrictionsReset: mode === "none" ? "per_game" : "per_series",
    actionSequence: sequence,
  };
}

export const RULESETS: DraftRuleset[] = [
  buildRuleset("std-bo1", "BO1", "none", "own"),
  buildRuleset("std-bo3", "BO3", "none", "own"),
  buildRuleset("std-bo5", "BO5", "none", "own"),
  buildRuleset("ff-soft-bo3", "BO3", "soft", "own"),
  buildRuleset("ff-soft-bo5", "BO5", "soft", "own"),
  buildRuleset("ff-hard-bo3", "BO3", "hard", "both"),
  buildRuleset("ff-hard-bo5", "BO5", "hard", "both"),
  buildRuleset("ff-hard-bo5-own", "BO5", "hard", "own"),
];

export const RULESET_INDEX = new Map(RULESETS.map((r) => [r.id, r]));

export interface CustomRulesetInput {
  format: SeriesFormat;
  mode: FearlessMode;
  scope: RestrictionScope;
  name?: string;
  sequence: DraftRulesetAction[];
  restrictPicks?: boolean;
  restrictBans?: boolean;
  restrictionsReset?: RestrictionsReset;
}

export function validateActionSequence(sequence: DraftRulesetAction[]): DraftRulesetAction[] {
  if (!Array.isArray(sequence) || sequence.length < 1) throw ERRORS.validation("A custom ruleset needs at least one action.");
  if (sequence.length > 40) throw ERRORS.validation("A custom ruleset can contain at most 40 actions.");
  const suppliedOrders = sequence.map((slot) => slot.order).filter((order): order is number => Number.isFinite(order));
  if (suppliedOrders.length > 0) {
    const unique = new Set(suppliedOrders);
    if (unique.size !== suppliedOrders.length || suppliedOrders.some((order, index) => order !== index + 1)) {
      throw ERRORS.validation("Action sequence orders must be unique and sequential.");
    }
  }
  const phaseRank: Record<DraftPhase, number> = {
    CONFIGURATION: 0,
    BAN_PHASE_1: 1,
    PICK_PHASE_1: 2,
    BAN_PHASE_2: 3,
    PICK_PHASE_2: 4,
    FINALIZATION: 5,
    COMPLETED: 6,
    INVALID: 7,
    CANCELLED: 8,
  };
  let lastPhase = -1;
  return sequence.map((slot, index) => {
    if (!CUSTOM_ACTION_TYPES.includes(slot.type)) throw ERRORS.validation(`Action ${index + 1} has an unsupported type.`);
    if (!CUSTOM_SIDES.includes(slot.side)) throw ERRORS.validation(`Action ${index + 1} has an unsupported side.`);
    if (!CUSTOM_ACTION_PHASES.includes(slot.phase)) throw ERRORS.validation(`Action ${index + 1} has an unsupported phase.`);
    const expectedPhasePrefix = slot.type === "ban" ? "BAN" : "PICK";
    if (!slot.phase.startsWith(expectedPhasePrefix)) {
      throw ERRORS.validation(`Action ${index + 1} is a ${slot.type} but declares phase ${slot.phase}.`);
    }
    if (phaseRank[slot.phase] < lastPhase) {
      throw ERRORS.validation(`Action ${index + 1} moves the draft phase backwards (${slot.phase}).`);
    }
    lastPhase = phaseRank[slot.phase];
    return { order: index + 1, type: slot.type, side: slot.side, phase: slot.phase };
  });
}

export function buildCustomRuleset(input: CustomRulesetInput): DraftRuleset {
  const actionSequence = validateActionSequence(input.sequence);
  if (!actionSequence.some((slot) => slot.type === "pick" && slot.side === "BLUE") || !actionSequence.some((slot) => slot.type === "pick" && slot.side === "RED")) {
    throw ERRORS.validation("A custom ruleset must include at least one BLUE pick and one RED pick.");
  }
  const bans = actionSequence.filter((slot) => slot.type === "ban").length;
  const picks = actionSequence.length - bans;
  return {
    id: "custom",
    name: input.name?.trim() || "Custom tournament rules",
    description: `Custom tournament sequence: ${actionSequence.length} actions (${bans} bans / ${picks} picks).`,
    format: input.format,
    mode: input.mode,
    restrictionsScope: input.scope,
    restrictPicks: input.restrictPicks ?? true,
    restrictBans: input.restrictBans ?? false,
    restrictionsReset: input.restrictionsReset ?? (input.mode === "none" ? "per_game" : "per_series"),
    actionSequence,
  };
}

export function banSlotsFor(side: Side, sequence: DraftRulesetAction[]): number {
  return sequence.filter((slot) => slot.type === "ban" && slot.side === side).length;
}

export function rulesetById(id: string): DraftRuleset | undefined {
  return RULESET_INDEX.get(id);
}

export function gamesForFormat(format: SeriesFormat): number {
  return format === "BO1" ? 1 : format === "BO3" ? 3 : 5;
}

/** Wins needed to close the series. */
export function winsNeeded(format: SeriesFormat): number {
  return format === "BO1" ? 1 : format === "BO3" ? 2 : 3;
}
