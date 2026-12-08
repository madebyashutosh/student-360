/** Client-safe types and limits for spreadsheet bulk imports. */
export const IMPORT_LIMITS = {
  maxRows: 1000,
  maxBytes: 4 * 1024 * 1024,
  /** Rows created per request when committing, so no single call approaches the serverless time limit. */
  batchSize: 20,
} as const;

export interface ImportFieldError {
  field: string;
  message: string;
}

export interface ImportRowPreview {
  /** Spreadsheet row number (header is row 1), shown to the user. */
  row: number;
  label: string;
  cells: Record<string, string>;
  errors: ImportFieldError[];
}

export interface ImportPreview {
  columns: { key: string; header: string }[];
  total: number;
  valid: number;
  invalid: number;
  rows: ImportRowPreview[];
}

export interface ImportRowOutcome {
  row: number;
  label: string;
  status: "created" | "failed";
  error?: string;
}

export interface ImportCommitResult {
  outcomes: ImportRowOutcome[];
}
