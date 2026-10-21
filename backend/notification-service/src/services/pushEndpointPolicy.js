'use strict';

const { isIP, BlockList } = require('node:net');
const { lookup } = require('node:dns').promises;

const APPROVED_PROVIDERS = Object.freeze({
  exactHosts: Object.freeze(['fcm.googleapis.com', 'updates.push.services.mozilla.com']),
  subdomainSuffixes: Object.freeze(['notify.windows.com', 'push.apple.com']),
});

// Reviewed 2026-10-20 against the IANA special-purpose registries:
// https://www.iana.org/assignments/iana-ipv4-special-registry/
// https://www.iana.org/assignments/iana-ipv6-special-registry/
// Reject entire special-purpose allocations, including globally reachable
// exceptions. IPv4 multicast is additionally excluded. No runtime registry fetch.
const IPV4_DENY = Object.freeze([
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10],
  ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.31.196.0', 24],
  ['192.52.193.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['192.175.48.0', 24], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
].map(Object.freeze));
// Only 2000::/3 is eligible. That excludes unspecified, loopback, mapped IPv4,
// NAT64/translation, discard-only, unique-local, link-local, deprecated site-local,
// multicast and unallocated space. These special allocations within 2000::/3
// are also denied; 2001::/23 includes Teredo, benchmarking, ORCHID and exceptions.
const IPV6_DENY = Object.freeze([
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16],
  ['2620:4f:8000::', 48], ['3fff::', 20],
].map(Object.freeze));
const v4Denied = new BlockList();
const v6Denied = new BlockList();
const v6Eligible = new BlockList();
for (const [address, prefix] of IPV4_DENY) v4Denied.addSubnet(address, prefix, 'ipv4');
for (const [address, prefix] of IPV6_DENY) v6Denied.addSubnet(address, prefix, 'ipv6');
v6Eligible.addSubnet('2000::', 3, 'ipv6');

class EndpointPolicyError extends Error {
  constructor(code) {
    super('Web Push endpoint rejected');
    this.name = 'EndpointPolicyError';
    this.code = code;
  }
}
function reject(code) { throw new EndpointPolicyError(code); }

function isPublicAddress(address) {
  if (typeof address !== 'string' || address.includes('%')) return false;
  const family = isIP(address);
  if (family === 4) return !v4Denied.check(address, 'ipv4');
  if (family === 6) {
    return v6Eligible.check(address, 'ipv6') && !v6Denied.check(address, 'ipv6');
  }
  return false;
}

function validHostname(hostname) {
  return typeof hostname === 'string' && hostname.length <= 253 &&
    hostname.split('.').length >= 2 && hostname.split('.').every(label =>
      label.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label));
}

function readConfiguration(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config) ||
      Object.keys(config).some(key => !['exactHosts', 'subdomainSuffixes'].includes(key))) {
    reject('INVALID_CONFIGURATION');
  }
  const result = {};
  for (const key of ['exactHosts', 'subdomainSuffixes']) {
    if (!Array.isArray(config[key])) reject('INVALID_CONFIGURATION');
    const entries = config[key].map(value => {
      if (!validHostname(value)) reject('INVALID_CONFIGURATION');
      const normalized = value.toLowerCase();
      // Phase 1 configuration can narrow, but cannot expand, owner approval.
      if (!APPROVED_PROVIDERS[key].includes(normalized)) reject('INVALID_CONFIGURATION');
      return normalized;
    });
    if (new Set(entries).size !== entries.length) reject('INVALID_CONFIGURATION');
    result[key] = Object.freeze(entries);
  }
  if (!result.exactHosts.length && !result.subdomainSuffixes.length) reject('INVALID_CONFIGURATION');
  return Object.freeze(result);
}

function validateDnsAnswers(answers) {
  if (!Array.isArray(answers) || !answers.length || answers.length > 64) reject('INVALID_DNS_ANSWERS');
  const addresses = answers.map(answer => {
    if (!answer || typeof answer !== 'object' || Array.isArray(answer) ||
        typeof answer.address !== 'string' || ![4, 6].includes(answer.family) ||
        isIP(answer.address) !== answer.family ||
        !isPublicAddress(answer.address)) reject('NON_PUBLIC_DNS_ANSWER');
    return Object.freeze({ address: answer.address, family: answer.family });
  });
  return Object.freeze(addresses);
}

function createEndpointPolicy(config, { resolve = lookup, dnsTimeoutMs = 2000 } = {}) {
  const providers = readConfiguration(config);
  if (typeof resolve !== 'function' || !Number.isInteger(dnsTimeoutMs) ||
      dnsTimeoutMs < 1 || dnsTimeoutMs > 5000) reject('INVALID_CONFIGURATION');

  function validateUrl(endpoint) {
    if (typeof endpoint !== 'string' || !endpoint.length || endpoint.length > 1024 ||
        /[\s\u0000-\u001f\u007f\\]/.test(endpoint) || endpoint.includes('#')) reject('INVALID_URL');
    // Require explicit // and an unambiguous ASCII authority. In particular,
    // prohibit userinfo (including empty userinfo), percent escapes and brackets.
    const authority = /^https:\/\/([^/?#]+)/i.exec(endpoint);
    if (!authority || !/^[a-z0-9.-]+(?::443)?$/i.test(authority[1])) reject('INVALID_URL');
    let parsed;
    try { parsed = new URL(endpoint); } catch { reject('INVALID_URL'); }
    if (parsed.protocol !== 'https:' || (parsed.port && parsed.port !== '443') ||
        parsed.username || parsed.password || parsed.hostname.endsWith('.') ||
        isIP(parsed.hostname) || !validHostname(parsed.hostname)) reject('INVALID_URL');
    const hostname = parsed.hostname.toLowerCase();
    const approved = providers.exactHosts.includes(hostname) || providers.subdomainSuffixes.some(
      suffix => hostname.length > suffix.length + 1 && hostname.endsWith(`.${suffix}`));
    if (!approved) reject('UNAPPROVED_HOST');
    // Return the original opaque endpoint unchanged, never URL.href.
    return Object.freeze({ endpoint, hostname, port: 443 });
  }

  async function validateEndpoint(endpoint) {
    const destination = validateUrl(endpoint);
    let timer;
    try {
      const deadline = new Promise((_, fail) => {
        timer = setTimeout(() => fail(new EndpointPolicyError('DNS_TIMEOUT')), dnsTimeoutMs);
      });
      const resolution = Promise.resolve().then(() => resolve(destination.hostname, { all: true, verbatim: true }));
      const answers = await Promise.race([resolution, deadline]);
      return Object.freeze({ ...destination, addresses: validateDnsAnswers(answers) });
    } catch (error) {
      if (error instanceof EndpointPolicyError) throw error;
      reject('DNS_FAILURE');
    } finally {
      clearTimeout(timer);
    }
  }

  return Object.freeze({ validateUrl, validateEndpoint });
}

// Standalone policy only. Future transport must resolve/validate at connection
// time and pin a returned address; validating then resolving again is unsafe.
module.exports = {
  APPROVED_PROVIDERS, IPV4_DENY, IPV6_DENY, EndpointPolicyError,
  isPublicAddress, validateDnsAnswers, createEndpointPolicy,
};
