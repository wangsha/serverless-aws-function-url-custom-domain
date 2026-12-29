"use strict";

const assert = require("node:assert");
const { describe, it } = require("node:test");
const Plugin = require("./index");

const baseConfig = {
  domains: ["subdomain1.yourdomain.com", "subdomain2.yourdomain.com"],
  hostedZoneName: "yourdomain.com.",
  certificateArn: "arn:aws:acm:us-east-1:xxxxx:certificate/xxxxxxx",
};
const functionUrl = { ApiLambdaFunctionUrl: { Type: "AWS::Lambda::Url" } };

const createPlugin = ({ urlDomain, resources = functionUrl, plugins = [] }) => {
  const messages = [];
  const serverless = {
    service: {
      custom: { urlDomain },
      provider: {
        compiledCloudFormationTemplate: {
          Resources: structuredClone(resources),
        },
      },
    },
    pluginManager: { getPlugins: () => plugins },
  };
  const plugin = new Plugin(
    serverless,
    {},
    { writeText: (text) => messages.push(text) },
  );
  return [plugin, messages];
};

const build = (options, resources) => {
  const [plugin] = createPlugin({
    urlDomain: { ...baseConfig, ...options },
    resources,
  });
  return plugin.createDeploymentArtifacts();
};
const distribution = (options, resources) =>
  build(options, resources).Resources.CloudFrontDistribution.Properties
    .DistributionConfig;

describe("CloudFront distribution", () => {
  it("uses the configured domains and certificate", () => {
    const config = distribution();
    assert.deepStrictEqual(config.Aliases, baseConfig.domains);
    assert.strictEqual(
      config.Comment,
      `Lambda FunctionURL ${baseConfig.domains.join(",")}`,
    );
    assert.strictEqual(
      config.ViewerCertificate.AcmCertificateArn,
      baseConfig.certificateArn,
    );
  });

  it("points at the function URL", () => {
    const [, split] = distribution().Origins[0].DomainName["Fn::Select"];
    assert.deepStrictEqual(split["Fn::Split"][1], {
      "Fn::GetAtt": ["ApiLambdaFunctionUrl", "FunctionUrl"],
    });
  });

  it("keeps the documented defaults", () => {
    const config = distribution();
    const behavior = config.DefaultCacheBehavior;
    assert.deepStrictEqual(behavior.ForwardedValues.Headers, [
      "Accept",
      "x-api-key",
      "Authorization",
      "User-Agent",
    ]);
    assert.strictEqual(behavior.DefaultTTL, 0);
    assert.strictEqual(
      config.ViewerCertificate.MinimumProtocolVersion,
      "TLSv1.2_2021",
    );
    assert(!("WebACLId" in config));
    assert(!("OriginReadTimeout" in config.Origins[0].CustomOriginConfig));
    assert(!("CachePolicyId" in behavior));
  });

  it("sets the origin read timeout", () => {
    [
      [120, 120],
      ["60", 60],
    ].forEach(([originReadTimeout, expected]) => {
      const origin = distribution({ originReadTimeout }).Origins[0]
        .CustomOriginConfig;
      assert.strictEqual(origin.OriginReadTimeout, expected);
    });
  });

  it("rejects an invalid origin read timeout", () => {
    [0, 121, 1.5, "abc", ""].forEach((originReadTimeout) => {
      assert.throws(() => build({ originReadTimeout }), /originReadTimeout/);
    });
  });

  it("sets the web ACL, including intrinsic functions", () => {
    const webAclId = { "Fn::ImportValue": "web-acl-arn" };
    assert.deepStrictEqual(distribution({ webAclId }).WebACLId, webAclId);
  });

  it("sets the minimum TLS protocol version", () => {
    const { ViewerCertificate } = distribution({
      minimumProtocolVersion: "TLSv1.2_2019",
    });
    assert.strictEqual(
      ViewerCertificate.MinimumProtocolVersion,
      "TLSv1.2_2019",
    );
  });

  it("replaces the legacy cache settings when policies are used", () => {
    const behavior = distribution({
      cachePolicyId: "cache-id",
      originRequestPolicyId: "request-id",
    }).DefaultCacheBehavior;
    assert.strictEqual(behavior.CachePolicyId, "cache-id");
    assert.strictEqual(behavior.OriginRequestPolicyId, "request-id");
    assert(!("ForwardedValues" in behavior));
    assert(!("DefaultTTL" in behavior));
  });

  it("requires a cache policy with an origin request policy", () => {
    assert.throws(
      () => build({ originRequestPolicyId: "request-id" }),
      /cachePolicyId/,
    );
  });

  it("keeps settings added to the distribution by the service", () => {
    const config = distribution(
      {},
      {
        ...functionUrl,
        CloudFrontDistribution: {
          Properties: {
            DistributionConfig: {
              IPV6Enabled: true,
              Origins: [{ ConnectionAttempts: 2 }],
            },
          },
        },
      },
    );
    assert.strictEqual(config.IPV6Enabled, true);
    assert.strictEqual(config.Origins[0].ConnectionAttempts, 2);
    assert.strictEqual(config.Origins[0].Id, "LambdaFunctionURL");
  });
});

describe("Route 53 records", () => {
  it("creates one record per domain by default", () => {
    const { Resources } = build();
    const names = [0, 1].map(
      (index) =>
        Resources[`Route53Record${index}`].Properties.RecordSets[0].Name,
    );
    assert.deepStrictEqual(names, baseConfig.domains);
  });

  it("creates no records when disabled", () => {
    assert(!("Route53Record0" in build({ route53: false }).Resources));
  });
});

describe("plugin", () => {
  it("leaves services without a function URL alone", () => {
    const [plugin, messages] = createPlugin({ resources: {} });
    assert.deepStrictEqual(plugin.createDeploymentArtifacts(), {
      Resources: {},
    });
    assert.deepStrictEqual(messages, ["no function url defined"]);
  });

  it("explains missing configuration", () => {
    const [plugin] = createPlugin({});
    assert.throws(
      () => plugin.createDeploymentArtifacts(),
      /custom\.urlDomain is missing/,
    );
  });

  it("prints the CloudFront domain", () => {
    class AwsInfo {
      gatheredData = {
        outputs: [
          {
            OutputKey: "CloudFrontDistributionDomain",
            OutputValue: "x.cloudfront.net",
          },
        ],
      };
    }
    const [plugin, messages] = createPlugin({
      urlDomain: baseConfig,
      plugins: [new AwsInfo()],
    });
    plugin.printSummary();
    assert.strictEqual(
      messages[1],
      `x.cloudfront.net (CNAME: ${baseConfig.domains})`,
    );
  });
});
