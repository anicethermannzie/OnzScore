'use strict';

// All resolution is injected; no DNS, HTTP, Redis or database connections.
const {
  APPROVED_PROVIDERS, IPV4_DENY, IPV6_DENY, EndpointPolicyError,
  isPublicAddress, validateDnsAnswers, createEndpointPolicy,
} = require('../src/services/pushEndpointPolicy');
const goodAnswers = () => [{ address: '8.8.8.8', family: 4 }];
const policy = () => createEndpointPolicy(APPROVED_PROVIDERS, { resolve: jest.fn(async () => goodAnswers()) });

function rejectsCode(fn, code) {
  try { fn(); } catch (error) {
    expect(error).toBeInstanceOf(EndpointPolicyError);
    expect(error.code).toBe(code);
    expect(error.message).toBe('Web Push endpoint rejected');
    return;
  }
  throw new Error('Expected endpoint rejection');
}

describe('explicit provider configuration', () => {
  test.each([
    undefined, null, {}, [], { exactHosts: [], subdomainSuffixes: [] },
    { exactHosts: ['googleapis.com'], subdomainSuffixes: [] },
    { exactHosts: [], subdomainSuffixes: ['com'] },
    { exactHosts: ['fcm.googleapis.com.'], subdomainSuffixes: [] },
    { exactHosts: ['https://fcm.googleapis.com'], subdomainSuffixes: [] },
    { exactHosts: ['fcm.googleapis.com', 'FCM.GOOGLEAPIS.COM'], subdomainSuffixes: [] },
    { exactHosts: ['fcm.googleapis.com'], subdomainSuffixes: [], wildcard: true },
  ].map(config => [config]))('fails closed for invalid configuration %#', config => {
    rejectsCode(() => createEndpointPolicy(config), 'INVALID_CONFIGURATION');
  });
  test('normalizes and snapshots configuration; permits approved subsets', () => {
    const config = { exactHosts: ['FCM.GOOGLEAPIS.COM'], subdomainSuffixes: [] };
    const p = createEndpointPolicy(config);
    config.exactHosts.push('attacker.example');
    expect(p.validateUrl('https://fcm.googleapis.com/a').hostname).toBe('fcm.googleapis.com');
    rejectsCode(() => p.validateUrl('https://attacker.example/a'), 'UNAPPROVED_HOST');
  });
  test.each([0, -1, 5001, NaN, '2000'])('rejects invalid DNS deadline %s', dnsTimeoutMs => {
    rejectsCode(() => createEndpointPolicy(APPROVED_PROVIDERS, { dnsTimeoutMs }), 'INVALID_CONFIGURATION');
  });
  test('rejects invalid resolver', () => {
    rejectsCode(() => createEndpointPolicy(APPROVED_PROVIDERS, { resolve: null }), 'INVALID_CONFIGURATION');
  });
});

describe('strict URL policy', () => {
  test.each([
    'https://fcm.googleapis.com/wp/opaque%2Ftoken?x=%2B&y=1',
    'https://updates.push.services.mozilla.com/wpush/v2/token',
    'https://wns2.example.notify.windows.com/w/?token=a',
    'https://web.push.apple.com/Q/token',
    'HTTPS://FCM.GOOGLEAPIS.COM:443/wp/token?case=Preserved',
  ])('preserves accepted endpoint %s', endpoint => {
    const destination = policy().validateUrl(endpoint);
    expect(destination.endpoint).toBe(endpoint);
    expect(destination.port).toBe(443);
    expect(Object.isFrozen(destination)).toBe(true);
  });
  test.each([
    'https://notify.windows.com/a', 'https://push.apple.com/a',
    'https://evilnotify.windows.com/a', 'https://evilpush.apple.com/a',
    'https://fcm.googleapis.com.evil.example/a', 'https://a.push.apple.com.evil.example/a',
    'https://a.fcm.googleapis.com/a', 'https://attacker.example/a',
    'https://push.services.mozilla.com/a',
  ])('rejects host boundary or unapproved host %s', endpoint => {
    rejectsCode(() => policy().validateUrl(endpoint), 'UNAPPROVED_HOST');
  });
  test.each([
    null, {}, '', 'http://fcm.googleapis.com/a', 'https:fcm.googleapis.com/a',
    '//fcm.googleapis.com/a', ' https://fcm.googleapis.com/a',
    'https://fcm.googleapis.com/a\n', 'https://fcm.googleapis.com/a b',
    'https://fcm.googleapis.com\\@attacker.example/a',
    'https://user:password@fcm.googleapis.com/a', 'https://@fcm.googleapis.com/a',
    'https://fcm.googleapis.com/a#fragment', 'https://fcm.googleapis.com/a#',
    'https://fcm.googleapis.com:8443/a', 'https://fcm.googleapis.com:0443/a',
    'https://fcm.googleapis.com:/a', 'https://fcm.googleapis.com./a',
    'https://fcm%2egoogleapis.com/a', 'https://a..push.apple.com/a',
    'https://-a.push.apple.com/a', 'https://a-.push.apple.com/a',
    'https://127.0.0.1/a', 'https://2130706433/a', 'https://0x7f000001/a',
    'https://0177.0.0.1/a', 'https://127.1/a', 'https://[::1]/a',
    'https://[::ffff:127.0.0.1]/a', 'https://8.8.8.8/a',
    `https://${'a'.repeat(64)}.push.apple.com/a`,
    `https://fcm.googleapis.com/${'x'.repeat(1024)}`,
  ])('rejects malformed, ambiguous or IP URL %#', endpoint => {
    rejectsCode(() => policy().validateUrl(endpoint), 'INVALID_URL');
  });
});

describe('conservative address classification', () => {
  test.each(['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111', '2001:4860:4860::8888'])(
    'accepts public address %s', address => expect(isPublicAddress(address)).toBe(true));
  test.each([...IPV4_DENY, ...IPV6_DENY])('rejects blocked subnet base %s/%s', address => {
    expect(isPublicAddress(address)).toBe(false);
  });
  test.each([
    '10.255.255.255', '100.127.255.255', '127.255.255.255', '169.254.169.254',
    '172.31.255.255', '192.168.255.255', '198.19.255.255', '255.255.255.255',
    '::', '::1', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '::ffff:808:808',
    '64:ff9b::808:808', '64:ff9b:1::1', '100::1', '100:0:0:1::1',
    'fc00::1', 'fdff::1', 'fe80::1', 'fec0::1', 'ff02::1', '5f00::1',
    '2001:1::1', '2001:2::1', '2001:20::1', '2002:808:808::1',
    '3fff:fff:ffff::1', 'fe80::1%eth0', '127.1', '0x7f000001', 'not-an-ip', null,
  ])('rejects special, mapped or invalid address %s', address => {
    expect(isPublicAddress(address)).toBe(false);
  });
  test.each(['9.255.255.255', '11.0.0.0', '100.63.255.255', '100.128.0.0',
    '172.15.255.255', '172.32.0.0', '198.17.255.255', '198.20.0.0'])(
    'does not overrun IPv4 CIDR boundary %s', address => expect(isPublicAddress(address)).toBe(true));
});

describe('injected DNS validation', () => {
  test('requests all answers and returns immutable validated destinations', async () => {
    const resolve = jest.fn(async () => [...goodAnswers(), { address: '2606:4700:4700::1111', family: 6 }]);
    const p = createEndpointPolicy(APPROVED_PROVIDERS, { resolve });
    const endpoint = 'https://fcm.googleapis.com/wp/token?opaque=%2F';
    const result = await p.validateEndpoint(endpoint);
    expect(resolve).toHaveBeenCalledWith('fcm.googleapis.com', { all: true, verbatim: true });
    expect(result.endpoint).toBe(endpoint);
    expect(result.addresses).toHaveLength(2);
    expect(Object.isFrozen(result.addresses)).toBe(true);
    expect(Object.isFrozen(result.addresses[0])).toBe(true);
  });
  test.each([
    [...goodAnswers(), { address: '127.0.0.1', family: 4 }],
    [...goodAnswers(), { address: '::ffff:10.0.0.1', family: 6 }],
    [{ address: '8.8.8.8', family: 6 }], [{ address: 'garbage', family: 4 }],
    [{ address: '8.8.8.8', family: '4' }], [null],
  ].map(answers => [answers]))('rejects mixed or malformed answer set %#', async answers => {
    const p = createEndpointPolicy(APPROVED_PROVIDERS, { resolve: async () => answers });
    await expect(p.validateEndpoint('https://fcm.googleapis.com/a')).rejects.toMatchObject({ code: 'NON_PUBLIC_DNS_ANSWER' });
  });
  test.each([[], null, {}, Array(65).fill({ address: '8.8.8.8', family: 4 })].map(answers => [answers]))(
    'rejects empty or excessive answers %#', answers => {
      rejectsCode(() => validateDnsAnswers(answers), 'INVALID_DNS_ANSWERS');
    });
  test('does not resolve unapproved hosts', async () => {
    const resolve = jest.fn();
    const p = createEndpointPolicy(APPROVED_PROVIDERS, { resolve });
    await expect(p.validateEndpoint('https://attacker.example/a')).rejects.toMatchObject({ code: 'UNAPPROVED_HOST' });
    expect(resolve).not.toHaveBeenCalled();
  });
  test('revalidates changing answers instead of caching approval', async () => {
    const resolve = jest.fn().mockResolvedValueOnce(goodAnswers())
      .mockResolvedValueOnce([{ address: '10.0.0.1', family: 4 }]);
    const p = createEndpointPolicy(APPROVED_PROVIDERS, { resolve });
    await p.validateEndpoint('https://fcm.googleapis.com/a');
    await expect(p.validateEndpoint('https://fcm.googleapis.com/a')).rejects.toMatchObject({ code: 'NON_PUBLIC_DNS_ANSWER' });
    expect(resolve).toHaveBeenCalledTimes(2);
  });
  test.each(['async', 'sync'])('sanitizes %s resolver failure', async mode => {
    const resolve = () => { if (mode === 'sync') throw new Error('sensitive DNS detail'); return Promise.reject(new Error('sensitive DNS detail')); };
    const p = createEndpointPolicy(APPROVED_PROVIDERS, { resolve });
    await expect(p.validateEndpoint('https://fcm.googleapis.com/a')).rejects.toMatchObject({ code: 'DNS_FAILURE', message: 'Web Push endpoint rejected' });
  });
  test('bounds DNS waits and safely ignores late completion', async () => {
    jest.useFakeTimers();
    try {
      let complete;
      const resolve = jest.fn(() => new Promise(done => { complete = done; }));
      const p = createEndpointPolicy(APPROVED_PROVIDERS, { resolve, dnsTimeoutMs: 20 });
      const result = p.validateEndpoint('https://fcm.googleapis.com/a');
      const assertion = expect(result).rejects.toMatchObject({ code: 'DNS_TIMEOUT' });
      await jest.advanceTimersByTimeAsync(20);
      await assertion;
      complete(goodAnswers());
      await Promise.resolve();
      expect(jest.getTimerCount()).toBe(0);
    } finally { jest.useRealTimers(); }
  });
});
