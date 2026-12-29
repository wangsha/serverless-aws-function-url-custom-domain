# AGENTS.md

Guidance for coding agents working on this repository. To use the plugin in
another project, read [README.md](README.md) instead.

## What this is

A Serverless Framework plugin, published to npm. While a service is packaged,
it finds the Lambda function URL in the compiled CloudFormation template and
adds a CloudFront distribution and Route 53 records for it.

- `index.js`: the whole plugin. It has no runtime dependencies; keep it so.
- `index.test.js`: tests, using Node's built-in test runner.
- `docs/`: documentation site in Docs7 (Mintlify-compatible) format.
- `.github/workflows/main.yml`: tests and npm publishing.
- `.github/workflows/`: also CodeQL, OpenSSF Scorecard and FOSSA license scans.

## Commands

```bash
npm ci
npm run format
npm run lint
npm test
```

Run lint and tests before you finish. Neither needs AWS credentials.

## Rules

- **Merging to `main` publishes to npm.** Never push to `main` directly, and do
  not merge without the maintainer's approval.
- Do not edit `version` in `package.json`. CI bumps it on release.
- Do not rename `.github/workflows/main.yml`. npm's trusted publisher
  configuration refers to it by name.
- Do not rename the `CloudFrontDistribution` or `Route53Record<n>` resources,
  or the `CloudFrontDistributionDomain` output. CloudFormation would replace
  live resources, or users' references would break.
- Changing a default changes every user's deployment. Prefer a new optional
  setting under `custom.urlDomain`.
- Pin GitHub Actions to a full commit SHA, with the version in a comment.
- Never forward the `Host` header. Lambda function URLs reject it.
- Keep merging into existing resources, because services extend the
  distribution in their own `serverless.yml`.

When you add a setting, also validate it, test it, and document it in
`README.md`.
