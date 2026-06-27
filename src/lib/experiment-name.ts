export function experimentName(base: string): string {
  const pr = process.env.GITHUB_PR_NUMBER;
  const sha = process.env.GITHUB_SHA?.slice(0, 7);
  const ref = process.env.GITHUB_REF_NAME;

  if (pr) return `${base}:pr-${pr}`;
  if (ref && sha) return `${base}:${ref}-${sha}`;
  return `${base}:local`;
}

export function ciMetadata() {
  return {
    pr: process.env.GITHUB_PR_NUMBER,
    sha: process.env.GITHUB_SHA,
    branch: process.env.GITHUB_REF_NAME,
    run_id: process.env.GITHUB_RUN_ID,
  };
}
