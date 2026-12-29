# Add a custom domain to an AWS Lambda function URL, without API Gateway

An AWS Lambda function URL is the quickest way to put a function on the
internet. The address isn't pretty, though:

```text
https://y5sf6twff7skuiumxqi433thzu0pmjlw.lambda-url.us-east-1.on.aws/
```

Function URLs have no custom domain setting of their own. The usual answer is to
put CloudFront in front, point Route 53 at it, and get the certificate and
headers right.

The `serverless-aws-function-url-custom-domain` plugin for Serverless Framework
does this for you. This guide goes from an empty folder to a function on your
own domain, using Serverless Framework 4. Version 3 works too.

## What you'll build

```text
app.example.com -> Route 53 -> CloudFront -> Lambda function URL
```

## Do you need API Gateway instead?

With a function URL and CloudFront, as in this guide:

- CloudFront waits up to 120 seconds for a response, or longer with a quota
  increase.
- The function URL itself costs nothing extra. CloudFront usage is billed
  separately.
- There are no usage plans, request validation or per-route throttling.

With API Gateway:

- HTTP APIs wait up to 30 seconds. REST APIs wait 29 seconds by default, which
  some types can raise.
- You pay per request.
- Custom domains are built in. Usage plans, request validation and per-route
  throttling are available, depending on the API type.

If your function does its own routing, for example with Express, FastAPI or
Flask, or if it needs more than 30 seconds to answer, a function URL is a good
fit. If you need usage plans or request validation, use API Gateway.

## Before you start

You need:

- Node.js and an AWS account with credentials set up
- A domain whose DNS is in a Route 53 public hosted zone
- A Serverless Framework account, which version 4 asks you to sign in to

## 1. Get a certificate in us-east-1

CloudFront only accepts certificates from `us-east-1`, whichever region your
function runs in. Using the wrong region is an easy mistake to make.

If you don't have a certificate that covers your domain, request one:

```bash
aws acm request-certificate \
  --region us-east-1 \
  --domain-name app.example.com \
  --validation-method DNS
```

Open the certificate in the AWS Certificate Manager console, choose **Create
records in Route 53**, and wait until its status is **Issued**. Copy its ARN.

## 2. Create the project

```bash
mkdir my-api && cd my-api
npm init -y
npm install --save-dev serverless@4 serverless-aws-function-url-custom-domain
```

Create `handler.js`:

```js
exports.main = async (event) => ({
  statusCode: 200,
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    message: "Hello from my own domain",
    userAgent: event.headers["user-agent"],
  }),
});
```

Create `serverless.yml`:

```yaml
service: my-api
frameworkVersion: "4"

provider:
  name: aws
  region: us-east-1 # any region works for the function
  runtime: nodejs22.x

plugins:
  - serverless-aws-function-url-custom-domain

custom:
  urlDomain:
    domains:
      - app.example.com
    hostedZoneName: example.com. # keep the trailing dot
    certificateArn: arn:aws:acm:us-east-1:123456789012:certificate/xxxxx

functions:
  api:
    handler: handler.main
    url: true # creates the function URL
```

Replace the domain, hosted zone and certificate ARN with your own.

## 3. Deploy

```bash
npx serverless deploy
```

The first deployment takes a few minutes, because CloudFront has to set up the
distribution. A test deployment took about four and a half.

Then try it:

```bash
curl https://app.example.com/
```

```json
{ "message": "Hello from my own domain", "userAgent": "curl/8.14.1" }
```

HTTP requests are redirected to HTTPS. If the name doesn't resolve yet, give DNS
a few minutes.

## Allow responses longer than 30 seconds

CloudFront waits 30 seconds for a response by default. Raise that limit and the
function's own timeout together:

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

## Add AWS WAF

Create a WAFv2 web ACL with `CLOUDFRONT` scope in `us-east-1`, then attach it:

```yaml
custom:
  urlDomain:
    # ...
    webAclId: arn:aws:wafv2:us-east-1:123456789012:global/webacl/my-acl/xxxxx
```

**The original function URL stays public.** Anyone who finds it can skip
CloudFront, and your WAF rules with it. Don't rely on WAF alone to protect the
function: check authentication in your code as well.

## If something goes wrong

- **CloudFront rejects the certificate.** Check that it's in `us-east-1`, has
  been issued, and covers every name in `domains`.
- **The domain doesn't resolve.** Check that `hostedZoneName` matches your zone,
  including the trailing dot, and that `route53` isn't set to `false`. That
  setting turns off the DNS records.
- **You get a 504 after 30 seconds.** Raise `originReadTimeout` and the
  function's `timeout`.
- **A header doesn't reach your function.** By default the plugin forwards
  `Accept`, `Authorization`, `x-api-key` and `User-Agent`, plus all cookies and
  query strings. The README shows [how to forward the rest][forward-headers].

## Clean up

```bash
npx serverless remove
```

This deletes the function, the CloudFront distribution and the DNS records. Your
certificate and hosted zone stay.

## Links

- [All settings][readme]
- [Plugin on npm][npm]
- [AWS: choosing between function URLs and API Gateway][decision]
- [Report a problem][issues]

[readme]: https://github.com/wangsha/serverless-aws-function-url-custom-domain#settings
[forward-headers]: https://github.com/wangsha/serverless-aws-function-url-custom-domain#forward-all-headers
[npm]: https://www.npmjs.com/package/serverless-aws-function-url-custom-domain
[decision]: https://docs.aws.amazon.com/lambda/latest/dg/furls-http-invoke-decision.html
[issues]: https://github.com/wangsha/serverless-aws-function-url-custom-domain/issues
