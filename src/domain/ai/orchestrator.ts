/**
 * AI Orchestrator with controlled tools (PRD §12). Vendor-independent.
 * The orchestrator may only call registered tools; each tool declares the
 * permission it requires. No tool can fabricate data — retrieval tools return
 * only records that exist in the evidence layer.
 */
export type Permission = "read:evidence" | "read:draft" | "read:macro" | "write:report";

export interface ToolContext {
  permissions: Set<Permission>;
  evidence: { id: string; label: string; text: string }[];
}

export interface ToolResult {
  ok: boolean;
  output: string;
  citations: string[];
}

export interface Tool {
  name: string;
  requires: Permission;
  run: (args: Record<string, unknown>, ctx: ToolContext) => ToolResult;
}

/** Tool: retrieve_evidence (already registered) */
export const RETRIEVE_EVIDENCE: Tool = {
  name: "retrieve_evidence",
  requires: "read:evidence",
  run: (args, ctx) => {
    const q = String(args.query ?? "").toLowerCase();
    const hits = ctx.evidence.filter((e) => e.text.toLowerCase().includes(q) || e.label.toLowerCase().includes(q));
    if (hits.length === 0) {
      return { ok: true, output: "No matching evidence found. Insufficient evidence to answer.", citations: [] };
    }
    return {
      ok: true,
      output: hits.map((h) => h.text).join(" "),
      citations: hits.map((h) => h.id),
    };
  },
};

/** Tool: generate_report — produces a grounded coaching report from evidence */
export const GENERATE_REPORT: Tool = {
  name: "generate_report",
  requires: "write:report",
  run: (args, ctx) => {
    const topic = String(args.topic ?? "").trim();
    if (!topic) {
      return { ok: false, output: "No topic provided.", citations: [] };
    }
    // Grounded: only use evidence already retrieved; never fabricate stats.
    const evidenceSummary = ctx.evidence
      .filter((e) => e.text.toLowerCase().includes(topic.toLowerCase()))
      .map((e) => e.text)
      .join(" ");
    const output = evidenceSummary
      ? `Report on "${topic}": ${evidenceSummary}`
      : `No evidence found for topic "${topic}". Insufficient evidence to generate report.`;
    return {
      ok: true,
      output,
      citations: ctx.evidence.filter((e) => e.text.toLowerCase().includes(topic.toLowerCase())).map((e) => e.id),
    };
  },
};

export class Orchestrator {
  private tools: Tool[];
  constructor(tools: Tool[] = [RETRIEVE_EVIDENCE]) { this.tools = tools; }

  register(tool: Tool): void {
    if (!this.tools.find((t) => t.name === tool.name)) this.tools.push(tool);
  }

  async ask(question: string, ctx: ToolContext): Promise<ToolResult> {
    const allowed = this.tools.filter((t) => ctx.permissions.has(t.requires));
    const retrieval = allowed.find((t) => t.name === "retrieve_evidence");
    if (!retrieval) {
      return { ok: false, output: "No permitted retrieval tool available; cannot answer with evidence.", citations: [] };
    }
    const res = retrieval.run({ query: question }, ctx);
    return res;
  }
}