# serverless-aws-function-url-custom-domain

[![Serverless Framework 3 and 4][serverless-badge]][serverless]
[![npm version][version-badge]][npm]
[![Weekly downloads][weekly-badge]][npm]
[![Monthly downloads][monthly-badge]][npm]
[![Yearly downloads][yearly-badge]][stats]
[![CI][ci-badge]][ci]
[![CodeQL][codeql-badge]][codeql]
[![FOSSA license scan][fossa-badge]][fossa]
[![OpenSSF Scorecard][scorecard-badge]][scorecard]
[![Context7 docs][context7-badge]][context7]
[![MIT license][license-badge]][license]

Add a custom domain to an AWS Lambda [function URL][function-urls], without API
Gateway. This [Serverless Framework][serverless] plugin adds a CloudFront
distribution and Route 53 records to your service when you deploy.

**[Documentation][docs]** · [Walkthrough][walkthrough] · [Release notes][releases]

```text
app.yourdomain.com -> Route 53 -> CloudFront -> Lambda function URL
```

- Several domains for one function
- Response timeouts of up to 120 seconds
- Optional AWS WAF, TLS policy and CloudFront cache policies
- No runtime dependencies

## Requirements

- Serverless Framework 3 or 4
- Node.js 18 or later
- An AWS Certificate Manager certificate for your domains, **in `us-east-1`**.
  CloudFront requires that region, whichever one your service uses.
- A Route 53 hosted zone, unless you manage DNS elsewhere

## Quick start

Install the plugin:

```bash
npm install --save-dev serverless-aws-function-url-custom-domain
```

Add it to `serverless.yml`:

```yaml
plugins:
  - serverless-aws-function-url-custom-domain

custom:
  urlDomain:
    domains:
      - app.yourdomain.com
    hostedZoneName: yourdomain.com. # keep the trailing dot
    certificateArn: arn:aws:acm:us-east-1:123456789012:certificate/xxxxx

functions:
  api:
    handler: handler.main
    url: true # creates the function URL
```

Deploy, then look up the CloudFront address:

```bash
serverless deploy
serverless info --verbose
```

```text
CloudFront domain name
xxxxx.cloudfront.net (CNAME: app.yourdomain.com)
```

The first deployment can take several minutes while CloudFront is set up.

Starting from scratch? Follow the [step-by-step walkthrough][walkthrough], which
also covers the certificate.

## Settings

All settings go under `custom.urlDomain`.

### Required

- `domains`: list of domains to serve. The certificate must cover all of them.
- `certificateArn`: ARN of the certificate in `us-east-1`.
- `hostedZoneName`: Route 53 hosted zone, with a trailing dot. Not needed when
  `route53` is `false`.

### Optional

- `route53` (default `true`): create Route 53 alias records for `domains`. Set
  it to `false` to manage DNS yourself.
- `originReadTimeout` (CloudFront default `30`): seconds CloudFront waits for a
  response from the function, from 1 to 120. Set the function's own `timeout`
  high enough too.
- `webAclId` (default none): AWS WAF web ACL to attach. For WAFv2, use the ARN
  of a web ACL with `CLOUDFRONT` scope, created in `us-east-1`.
- `minimumProtocolVersion` (default `TLSv1.2_2021`): CloudFront
  [security policy][security-policy] for viewer connections.
- `cachePolicyId` (default none): CloudFront cache policy. Replaces the plugin's
  built-in forwarding and caching settings.
- `originRequestPolicyId` (default none): CloudFront origin request policy.
  Requires `cachePolicyId`.

## Recipes

### Forward all headers

By default the function receives all query strings and cookies, plus the
`Accept`, `x-api-key`, `Authorization` and `User-Agent` headers. To forward
every viewer header except `Host`, use the AWS managed policies:

```yaml
custom:
  urlDomain:
    # ...
    # CachingDisabled
    cachePolicyId: 4135ea2d-6df8-44a3-9df3-4b5a84be39ad
    # AllViewerExceptHostHeader
    originRequestPolicyId: b689b0a8-53d0-40ab-baf2-68738e2966ac
```

`CachingDisabled` also turns off CloudFront caching and compression. Do not use
a policy that forwards the `Host` header, because Lambda function URLs reject
it.

### Allow slow responses

```yaml
custom:
  urlDomain:
    # ...
    originReadTimeout: 120

functions:
  api:
    handler: handler.main
    timeout: 120
    url: true
```

### Change other CloudFront settings

The distribution is a normal CloudFormation resource, `CloudFrontDistribution`,
so you can extend it or override the plugin's values:

```yaml
resources:
  Resources:
    CloudFrontDistribution:
      Properties:
        DistributionConfig:
          IPV6Enabled: true
          PriceClass: PriceClass_All # the plugin's default is PriceClass_100
```

## Good to know

- **The function URL stays public.** Requests sent straight to it bypass
  CloudFront, including any web ACL. Do not rely on WAF alone to protect the
  function.
- Each service gets one distribution. If several functions have a URL, only the
  last one in the compiled template gets the custom domain.
- Removing the service also deletes the distribution and DNS records.

## IAM permissions

The credentials you deploy with need these permissions, as well as the ones
Serverless already uses:

- `cloudfront:CreateDistribution`
- `cloudfront:GetDistribution`
- `cloudfront:UpdateDistribution`
- `cloudfront:DeleteDistribution`
- `cloudfront:TagResource`
- `route53:ListHostedZones`
- `route53:ChangeResourceRecordSets`
- `route53:GetHostedZone`
- `route53:ListResourceRecordSets`
- `acm:ListCertificates`

## Using it with coding agents

Agents can read these docs through [Context7][context7], using the library ID
`/wangsha/serverless-aws-function-url-custom-domain`. For example:

```text
Add a custom domain to my Lambda function URL with
serverless-aws-function-url-custom-domain. use context7
```

Agents working on the plugin itself should follow [AGENTS.md][agents].

## Download stats

The badges at the top show live npm downloads for the last week, month and
year. See the [download history chart][stats] for the trend.

## Contributing

```bash
npm ci
npm run lint
npm test
```

Merging to `main` publishes a new version to npm. Report vulnerabilities as
described in [SECURITY.md][security].

## References

- [AWS Lambda function URLs][function-urls]
- [Serverless plugin directory page][directory]

## License

[MIT][license]

[npm]: https://www.npmjs.com/package/serverless-aws-function-url-custom-domain
[stats]: https://npm-stat.com/charts.html?package=serverless-aws-function-url-custom-domain
[version-badge]: https://img.shields.io/npm/v/serverless-aws-function-url-custom-domain
[weekly-badge]: https://img.shields.io/npm/dw/serverless-aws-function-url-custom-domain
[monthly-badge]: https://img.shields.io/npm/dm/serverless-aws-function-url-custom-domain
[yearly-badge]: https://img.shields.io/npm/dy/serverless-aws-function-url-custom-domain
[ci]: https://github.com/wangsha/serverless-aws-function-url-custom-domain/actions/workflows/main.yml
[ci-badge]: https://github.com/wangsha/serverless-aws-function-url-custom-domain/actions/workflows/main.yml/badge.svg?branch=main
[codeql]: https://github.com/wangsha/serverless-aws-function-url-custom-domain/actions/workflows/codeql.yml
[codeql-badge]: https://github.com/wangsha/serverless-aws-function-url-custom-domain/actions/workflows/codeql.yml/badge.svg?branch=main
[fossa]: https://github.com/wangsha/serverless-aws-function-url-custom-domain/actions/workflows/fossa.yml
[fossa-badge]: https://img.shields.io/github/actions/workflow/status/wangsha/serverless-aws-function-url-custom-domain/fossa.yml?branch=main&label=FOSSA
[scorecard]: https://scorecard.dev/viewer/?uri=github.com/wangsha/serverless-aws-function-url-custom-domain
[scorecard-badge]: https://api.scorecard.dev/projects/github.com/wangsha/serverless-aws-function-url-custom-domain/badge
[context7]: https://context7.com/wangsha/serverless-aws-function-url-custom-domain
[context7-badge]: https://img.shields.io/badge/Context7-docs-00875A
[license-badge]: https://img.shields.io/badge/license-MIT-brightgreen
[function-urls]: https://docs.aws.amazon.com/lambda/latest/dg/urls-configuration.html
[serverless]: https://www.serverless.com/framework
[serverless-badge]: https://img.shields.io/badge/serverless-3%20%7C%204-FD5750
[license]: https://github.com/wangsha/serverless-aws-function-url-custom-domain/blob/main/LICENSE
[agents]: https://github.com/wangsha/serverless-aws-function-url-custom-domain/blob/main/AGENTS.md
[security]: https://github.com/wangsha/serverless-aws-function-url-custom-domain/blob/main/SECURITY.md
[security-policy]: https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/secure-connections-supported-viewer-protocols-ciphers.html
[directory]: https://www.serverless.com/plugins/serverless-aws-function-url-custom-domain
[releases]: https://github.com/wangsha/serverless-aws-function-url-custom-domain/releases
[docs]: https://wangsha-serverless-aws-function-url-cust.docs7.io/
[walkthrough]: https://wangsha-serverless-aws-function-url-cust.docs7.io/walkthrough
