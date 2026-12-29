/* eslint-env mocha */
const assert = require('assert');
const ServerlessAWSFunctionURLCustomDomainPlugin = require('./index');

const render = (options) => {
  const plugin = new ServerlessAWSFunctionURLCustomDomainPlugin();
  const template = plugin.getCloudfrontResources({
    domains: ['subdomain1.yourdomain.com'],
    hostedZoneName: 'yourdomain.com.',
    certificateArn: 'arn:aws:acm:us-east-1:xxxxx:certificate/xxxxxxx',
    ...options,
  });
  return template.Resources.CloudFrontDistribution.Properties.DistributionConfig;
};

describe('#getCloudfrontResources()', () => {
  it('domains should be a list', () => {
    const domains = ['subdomain1.yourdomain.com', 'subdomain2.yourdomain.com'];
    const config = render({ domains, route53: true });
    assert.strictEqual(config.Aliases, domains);
    assert.strictEqual(config.Comment, `Lambda FunctionURL ${domains.join(',')}`);
  });

  it('keeps existing defaults and forwards User-Agent', () => {
    const config = render();
    assert.deepStrictEqual(
      config.DefaultCacheBehavior.ForwardedValues.Headers,
      ['Accept', 'x-api-key', 'Authorization', 'User-Agent'],
    );
    assert.strictEqual(config.DefaultCacheBehavior.DefaultTTL, 0);
    assert.strictEqual(config.ViewerCertificate.MinimumProtocolVersion, 'TLSv1.2_2021');
    assert(!('WebACLId' in config));
    assert(!('OriginReadTimeout' in config.Origins[0].CustomOriginConfig));
    assert(!('CachePolicyId' in config.DefaultCacheBehavior));
  });

  it('sets the origin read timeout', () => {
    [[120, 120], ['60', 60]].forEach(([originReadTimeout, expected]) => {
      const origin = render({ originReadTimeout }).Origins[0].CustomOriginConfig;
      assert.strictEqual(origin.OriginReadTimeout, expected);
    });
  });

  it('rejects an invalid origin read timeout', () => {
    [0, 121, 1.5, 'abc', ''].forEach((originReadTimeout) => {
      assert.throws(() => render({ originReadTimeout }), /originReadTimeout/);
    });
  });

  it('sets the web ACL, including intrinsic functions', () => {
    const webAclId = { 'Fn::ImportValue': 'web-acl-arn' };
    assert.deepStrictEqual(render({ webAclId }).WebACLId, webAclId);
  });

  it('sets the minimum TLS protocol version', () => {
    const certificate = render({ minimumProtocolVersion: 'TLSv1.2_2019' }).ViewerCertificate;
    assert.strictEqual(certificate.MinimumProtocolVersion, 'TLSv1.2_2019');
  });

  it('replaces the legacy cache settings when policies are used', () => {
    const behavior = render({
      cachePolicyId: 'cache-id',
      originRequestPolicyId: 'request-id',
    }).DefaultCacheBehavior;
    assert.strictEqual(behavior.CachePolicyId, 'cache-id');
    assert.strictEqual(behavior.OriginRequestPolicyId, 'request-id');
    assert(!('ForwardedValues' in behavior));
    assert(!('DefaultTTL' in behavior));
  });

  it('requires a cache policy with an origin request policy', () => {
    assert.throws(() => render({ originRequestPolicyId: 'request-id' }), /cachePolicyId/);
  });
});
