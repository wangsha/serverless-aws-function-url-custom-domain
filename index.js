"use strict";

// Fixed hosted zone ID that AWS uses for every CloudFront alias record.
const CLOUDFRONT_HOSTED_ZONE_ID = "Z2FDTNDATAQYW2";

const isObject = (value) => value !== null && typeof value === "object";

// Merges source into target, index by index for arrays, so that settings people
// add to the same resources in their own serverless.yml are kept.
const deepMerge = (target, source) => {
  Object.entries(source).forEach(([key, value]) => {
    if (
      Object.hasOwn(target, key) &&
      isObject(value) &&
      isObject(target[key])
    ) {
      deepMerge(target[key], value);
    } else if (value !== undefined) {
      target[key] = value;
    }
  });
  return target;
};

const parseReadTimeout = (value) => {
  const timeout = Number(value);
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 120) {
    throw new Error(
      "urlDomain.originReadTimeout must be a whole number of seconds between 1 and 120",
    );
  }
  return timeout;
};

const buildCacheBehavior = ({ cachePolicyId, originRequestPolicyId }) => {
  if (originRequestPolicyId && !cachePolicyId) {
    throw new Error(
      "urlDomain.originRequestPolicyId requires urlDomain.cachePolicyId",
    );
  }

  const behavior = {
    TargetOriginId: "LambdaFunctionURL",
    ViewerProtocolPolicy: "redirect-to-https",
    Compress: true,
    AllowedMethods: [
      "HEAD",
      "DELETE",
      "POST",
      "GET",
      "OPTIONS",
      "PUT",
      "PATCH",
    ],
    CachedMethods: ["HEAD", "OPTIONS", "GET"],
  };

  // CloudFront rejects ForwardedValues and DefaultTTL alongside a cache policy.
  if (cachePolicyId) {
    behavior.CachePolicyId = cachePolicyId;
    if (originRequestPolicyId) {
      behavior.OriginRequestPolicyId = originRequestPolicyId;
    }
    return behavior;
  }

  behavior.DefaultTTL = 0;
  behavior.ForwardedValues = {
    QueryString: true,
    // Never add Host: Lambda function URLs reject requests for another host.
    Headers: ["Accept", "x-api-key", "Authorization", "User-Agent"],
    Cookies: { Forward: "all" },
  };
  return behavior;
};

const buildCloudFrontResources = (config, functionUrlResourceName) => {
  const { domains, originReadTimeout, webAclId } = config;

  // Splits https://<host>/ so that the host name is at index 2.
  const functionUrl = {
    "Fn::GetAtt": [functionUrlResourceName, "FunctionUrl"],
  };
  const urlParts = { "Fn::Split": ["/", functionUrl] };

  const originConfig = {
    HTTPPort: 80,
    HTTPSPort: 443,
    OriginProtocolPolicy: "https-only",
    OriginSSLProtocols: ["TLSv1", "TLSv1.1", "TLSv1.2"],
  };
  if (originReadTimeout !== undefined && originReadTimeout !== null) {
    originConfig.OriginReadTimeout = parseReadTimeout(originReadTimeout);
  }

  const distributionConfig = {
    Enabled: true,
    PriceClass: "PriceClass_100",
    HttpVersion: "http2",
    Comment: `Lambda FunctionURL ${domains ?? ""}`,
    Origins: [
      {
        Id: "LambdaFunctionURL",
        DomainName: { "Fn::Select": [2, urlParts] },
        OriginPath: "",
        CustomOriginConfig: originConfig,
      },
    ],
    DefaultCacheBehavior: buildCacheBehavior(config),
    Aliases: domains,
    ViewerCertificate: {
      SslSupportMethod: "sni-only",
      MinimumProtocolVersion: config.minimumProtocolVersion || "TLSv1.2_2021",
      AcmCertificateArn: config.certificateArn,
    },
  };
  if (webAclId) {
    distributionConfig.WebACLId = webAclId;
  }

  return {
    Resources: {
      CloudFrontDistribution: {
        Type: "AWS::CloudFront::Distribution",
        DeletionPolicy: "Delete",
        Properties: { DistributionConfig: distributionConfig },
      },
    },
    Outputs: {
      CloudFrontDistributionDomain: {
        Value: { "Fn::GetAtt": ["CloudFrontDistribution", "DomainName"] },
      },
    },
  };
};

const buildRoute53Resources = ({ domains = [], hostedZoneName }) => ({
  Resources: Object.fromEntries(
    domains.map((domain, index) => [
      `Route53Record${index}`,
      {
        Type: "AWS::Route53::RecordSetGroup",
        DeletionPolicy: "Delete",
        DependsOn: ["CloudFrontDistribution"],
        Properties: {
          HostedZoneName: hostedZoneName,
          RecordSets: [
            {
              Name: domain,
              Type: "A",
              AliasTarget: {
                HostedZoneId: CLOUDFRONT_HOSTED_ZONE_ID,
                DNSName: {
                  "Fn::GetAtt": ["CloudFrontDistribution", "DomainName"],
                },
              },
            },
          ],
        },
      },
    ]),
  ),
});

class ServerlessAWSFunctionURLCustomDomainPlugin {
  constructor(serverless, options, utils = {}) {
    this.serverless = serverless;
    this.options = options;
    this.utils = utils;

    this.hooks = {
      "before:package:finalize": this.createDeploymentArtifacts.bind(this),
      "aws:info:displayStackOutputs": this.printSummary.bind(this),
    };
  }

  createDeploymentArtifacts() {
    const template =
      this.serverless.service.provider.compiledCloudFormationTemplate;

    // With several function URLs, the last one gets the custom domain.
    const functionUrlResourceName = Object.keys(template.Resources)
      .filter((name) => template.Resources[name].Type === "AWS::Lambda::Url")
      .pop();

    if (!functionUrlResourceName) {
      this.print("no function url defined");
      return template;
    }

    const config = this.getConfig();
    if (!config) {
      throw new Error(
        "custom.urlDomain is missing from the service configuration",
      );
    }

    deepMerge(
      template,
      buildCloudFrontResources(config, functionUrlResourceName),
    );
    const { route53 = true } = config;
    if (route53) {
      deepMerge(template, buildRoute53Resources(config));
    }
    return template;
  }

  printSummary() {
    const awsInfo = this.serverless.pluginManager
      .getPlugins()
      .find((plugin) => plugin.constructor.name === "AwsInfo");
    const output = awsInfo?.gatheredData?.outputs?.find(
      ({ OutputKey }) => OutputKey === "CloudFrontDistributionDomain",
    );

    if (output?.OutputValue) {
      this.print("CloudFront domain name");
      this.print(
        `${output.OutputValue} (CNAME: ${this.getConfig()?.domains ?? []})`,
      );
    }
  }

  getConfig() {
    return this.serverless.service.custom?.urlDomain;
  }

  print(message) {
    if (this.utils.writeText) {
      this.utils.writeText(message);
    } else {
      this.serverless.cli.consoleLog(message);
    }
  }
}

module.exports = ServerlessAWSFunctionURLCustomDomainPlugin;
