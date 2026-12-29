export type Role =
  | "director" | "investigador" | "guionista" | "copywriter" | "editor"
  | "qa" | "cumplimiento" | "publicador" | "analista";

export const ROLES: Role[] = [
  "director", "investigador", "guionista", "copywriter", "editor", "qa", "cumplimiento", "publicador", "analista",
];

export type VideoStatus =
  | "idea" | "research" | "script" | "copy" | "editing" | "qa" | "compliance"
  | "awaiting_approval" | "approved" | "rejected" | "publishing" | "published" | "failed";

export type Brand = {
  id: string;
  name: string;
  language: string;
  timezone: string;
  niche: string;
  audience: string;
  voice: { persona: string; tts: { engine: "edge" | "gemini" | "silent"; voice: string; style: string; rate?: string } };
  slots: { time: string; format: string; description: string }[];
  visual: Record<string, string>;
  cta: { keyword: string; spoken: string; link: string; linkLabel: string; links?: { youtube?: string; instagram?: string; tiktok?: string } };
  /** Serie educativa por episodios (el Director la sigue en orden). */
  series?: { name: string; episodes: { title: string; brief: string }[] };
  /** Mezcla de cierres: comunidad la mayoría de las veces, broker 1 de cada N episodios. */
  ctas?: { brokerEvery: number; community: Brand["cta"]; broker: Brand["cta"] };
  copy: { affiliateDisclosure: string; riskWarning: string; baseHashtags: string[] };
  compliance: { rules: string[]; bannedPatterns: string[] };
  quality: { minScore: number; maxAttempts: number; rubric: string[] };
  autoApprove: boolean;
  /** Si llega la hora sin respuesta de Mateo y el video pasó calidad y cumplimiento, se aprueba solo (por defecto sí). */
  approveAtSlot?: boolean;
  insights?: string[];
};

export type Brief = { slot: string; format: string; angle: string; why: string; episode?: number; /** Número corrido del episodio (no vuelve a 1 al terminar el temario). */ seq?: number; series?: string; ctaKind?: "community" | "broker"; viral?: string; remixOf?: string };
export type Research = { topic: string; facts: { fact: string; source?: string }[]; hooks: string[]; sources: { title: string; url: string }[] };
export type Scene = { type: string; voice: string; highlight?: string[]; [k: string]: unknown };
export type Script = { title: string; scenes: Scene[]; hook?: { formula: string; score: number; verdict: string } };
export type Copy = {
  youtube: { title: string; description: string; tags: string[] };
  tiktok: { caption: string };
  instagram: { caption: string };
  pinnedComment: string;
  /** Resumen en puntos para mandar por DM a quien comente la palabra clave de la serie. */
  summary?: string;
};
export type QA = { score: number; issues: string[]; fixes: string[]; pass: boolean; violations?: string[] };
export type Compliance = { pass: boolean; violations: string[] };

export type Video = {
  id: string;
  brand_id: string;
  slot: string;
  format: string;
  status: VideoStatus;
  brief?: Brief | null;
  research?: Research | null;
  script?: Script | null;
  copy?: Copy | null;
  qa?: QA | null;
  compliance?: Compliance | null;
  video_path?: string | null;
  attempts: number;
  feedback?: string | null;
  published?: Record<string, unknown> | null;
  stats?: Record<string, unknown> | null;
};
