var assert = require('assert');
describe('Array', function () {
  describe('#getCloudfrontResources()', function () {
    it('domains should be a list', function () {
      const ServerlessAWSFunctionURLCustomDomainPlugin = require('./index')
      config = {
        domains: ['sudomain1.yourdomain.com', 'subdomain2.yourdomain.com'],
        hostedZoneName: 'yourdomain.com.',
        certificateArn: 'arn:aws:acm:us-east-1:xxxxx:certificate/xxxxxxx',
        route53: true
      }
      var plugin = new ServerlessAWSFunctionURLCustomDomainPlugin();
      var resources = plugin.getCloudfrontResources(config);
      console.log(resources['Resources']['CloudFrontDistribution']['Properties']['DistributionConfig']['Comment'])
      assert(resources['Resources']['CloudFrontDistribution']['Properties']['DistributionConfig']['Aliases'] == config['domains']);

    });

    const ServerlessAWSFunctionURLCustomDomainPlugin = require('./index');
    const render = (options) => new ServerlessAWSFunctionURLCustomDomainPlugin().getCloudfrontResources({
      domains: ['subdomain1.yourdomain.com'],
      hostedZoneName: 'yourdomain.com.',
      certificateArn: 'arn:aws:acm:us-east-1:xxxxx:certificate/xxxxxxx',
      ...options,
    }).Resources.CloudFrontDistribution.Properties.DistributionConfig;

    it('keeps existing defaults and forwards User-Agent', function () {
      const config = render();
      assert.deepStrictEqual(config.DefaultCacheBehavior.ForwardedValues.Headers, ['Accept', 'x-api-key', 'Authorization', 'User-Agent']);
      assert.strictEqual(config.DefaultCacheBehavior.DefaultTTL, 0);
      assert.strictEqual(config.ViewerCertificate.MinimumProtocolVersion, 'TLSv1.2_2021');
      assert(!('WebACLId' in config));
      assert(!('OriginReadTimeout' in config.Origins[0].CustomOriginConfig));
      assert(!('CachePolicyId' in config.DefaultCacheBehavior));
    });

    it('sets the origin read timeout', function () {
      assert.strictEqual(render({ originReadTimeout: 120 }).Origins[0].CustomOriginConfig.OriginReadTimeout, 120);
      assert.strictEqual(render({ originReadTimeout: '60' }).Origins[0].CustomOriginConfig.OriginReadTimeout, 60);
    });

    it('rejects an invalid origin read timeout', function () {
      [0, 121, 1.5, 'abc', ''].forEach((originReadTimeout) => {
        assert.throws(() => render({ originReadTimeout }), /originReadTimeout/);
      });
    });

    it('sets the web ACL, including intrinsic functions', function () {
      const webAclId = { 'Fn::ImportValue': 'web-acl-arn' };
      assert.deepStrictEqual(render({ webAclId }).WebACLId, webAclId);
    });

    it('sets the minimum TLS protocol version', function () {
      assert.strictEqual(render({ minimumProtocolVersion: 'TLSv1.2_2019' }).ViewerCertificate.MinimumProtocolVersion, 'TLSv1.2_2019');
    });

    it('replaces the legacy cache settings when policies are used', function () {
      const behavior = render({ cachePolicyId: 'cache-id', originRequestPolicyId: 'request-id' }).DefaultCacheBehavior;
      assert.strictEqual(behavior.CachePolicyId, 'cache-id');
      assert.strictEqual(behavior.OriginRequestPolicyId, 'request-id');
      assert(!('ForwardedValues' in behavior));
      assert(!('DefaultTTL' in behavior));
    });

    it('requires a cache policy with an origin request policy', function () {
      assert.throws(() => render({ originRequestPolicyId: 'request-id' }), /cachePolicyId/);
    });
  });
});
