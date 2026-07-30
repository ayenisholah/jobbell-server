import { DEFAULT_JOB_POLICY } from "@/lib/job-policy";
import type { CollectedJob, JobPolicyConfig, JobPolicyContext, MatchDecision, PolicyKeywordFields } from "@/lib/types";

const fullStackPattern = /\b(full[- ]?stack|frontend\s*(?:and|&|\/)\s*backend|react.*(?:node|python|java|go)|(?:node|python|java|go).*react)\b/i;
const aiPattern = /\b(ai|artificial intelligence|machine learning|ml engineer|llm|large language model|generative ai|genai|nlp|computer vision|deep learning)\b/i;
const remotePattern = /\b(remote|distributed|work from anywhere)\b/i;
const worldwidePattern = /\b(worldwide|anywhere in the world|global remote|international candidates?|nigeria|africa|emea)\b/i;
const usOnlyPattern = /\b(us only|u\.?s\.? only|must (?:be|reside|live|located) in (?:the )?(?:u\.?s\.?|united states)|authorized to work in (?:the )?(?:u\.?s\.?|united states)|no sponsorship|cannot sponsor|w-?2 only|within the united states)\b/i;

const policyFields = ["title", "company", "location", "description", "source"] as const;

function fieldValues(job: CollectedJob, sourceNames: string[]): Record<keyof PolicyKeywordFields, string> {
  return {
    title: job.title,
    company: job.company,
    location: job.location,
    description: job.description,
    source: sourceNames.join("\n"),
  };
}

function includesTerm(value: string, term: string) {
  return value.toLocaleLowerCase().includes(term.toLocaleLowerCase());
}

export function evaluateJob(
  job: CollectedJob,
  now = new Date(),
  policy: JobPolicyConfig = DEFAULT_JOB_POLICY,
  context: JobPolicyContext = {},
): MatchDecision {
  const searchable = `${job.title}\n${job.description}`;
  const locationText = `${job.location}\n${job.description}`;
  const fullStack = fullStackPattern.test(searchable);
  const ai = aiPattern.test(searchable);
  const remote = remotePattern.test(locationText);
  const worldwide = worldwidePattern.test(locationText);
  const usOnly = usOnlyPattern.test(locationText);
  const tags: string[] = [];
  const reasons: string[] = [];
  const rejectionReasons: string[] = [];

  if (fullStack) tags.push("Full Stack");
  if (ai) tags.push("AI");
  if (remote) tags.push("Remote");

  if (context.manualDecision === "REJECT") {
    rejectionReasons.push(context.manualReason?.trim() || "manually rejected by admin");
  } else if (context.manualDecision === "ALLOW") {
    reasons.push(context.manualReason?.trim() || "manually allowed by admin");
  } else {
    const values = fieldValues(job, context.sourceNames ?? []);
    for (const field of policyFields) {
      const included = policy.include[field];
      if (included.length && !included.some((term) => includesTerm(values[field], term))) {
        rejectionReasons.push(`${field} does not match any required keyword`);
      }
      const excluded = policy.exclude[field].find((term) => includesTerm(values[field], term));
      if (excluded) rejectionReasons.push(`${field} contains blocked keyword “${excluded}”`);
    }
    if (policy.remoteOnly && !remote) rejectionReasons.push("job is not explicitly remote");
    if (policy.maxAgeMinutes !== null) {
      const observedAt = job.publishedAt ?? context.observedAt;
      if (observedAt && observedAt < new Date(now.getTime() - policy.maxAgeMinutes * 60_000)) {
        rejectionReasons.push(`job is older than ${policy.maxAgeMinutes} minutes`);
      }
    }
    if (!rejectionReasons.length) reasons.push("allowed by admin policy");
  }

  const rejected = context.manualDecision === "REJECT"
    || context.manualDecision !== "ALLOW" && rejectionReasons.length > 0;
  return {
    status: rejected ? "REJECTED" : "MATCHED",
    score: rejected ? 0 : 100,
    tags,
    reasons,
    rejectionReasons,
    remoteWorldwide: remote && worldwide && !usOnly,
  };
}
