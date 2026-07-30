export type TimestampConfidence = "EXACT" | "EMAIL_RECEIVED" | "FIRST_SEEN";

export type CollectedJob = {
  externalId: string;
  sourceUrl: string;
  title: string;
  company: string;
  companyWebsite?: string | null;
  companyCountry?: string | null;
  companySizeMin?: number | null;
  companySizeMax?: number | null;
  startupSignal?: boolean;
  location: string;
  description: string;
  applyUrl: string;
  publishedAt?: Date | null;
  timestampConfidence: TimestampConfidence;
};

export type SourceConfig = {
  url?: string;
  boardToken?: string;
  site?: string;
  startupFocused?: boolean;
  company?: string;
  companyWebsite?: string;
  companyCountry?: string;
  companySizeMin?: number;
  companySizeMax?: number;
  savedSearchUrl?: string;
  intervalSeconds?: number;
};

export type MatchDecision = {
  status: "MATCHED" | "REJECTED" | "REVIEW";
  score: number;
  tags: string[];
  reasons: string[];
  rejectionReasons: string[];
  remoteWorldwide: boolean;
};

export type PolicyKeywordFields = {
  title: string[];
  company: string[];
  location: string[];
  description: string[];
  source: string[];
};

export type JobPolicyConfig = {
  include: PolicyKeywordFields;
  exclude: PolicyKeywordFields;
  remoteOnly: boolean;
  maxAgeMinutes: number | null;
};

export type JobPolicyContext = {
  sourceNames?: string[];
  manualDecision?: "AUTO" | "ALLOW" | "REJECT";
  manualReason?: string | null;
  observedAt?: Date;
};

export type Connector = {
  collect(config: SourceConfig, since: Date): Promise<CollectedJob[]>;
};
