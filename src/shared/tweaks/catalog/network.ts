/**
 * DNS providers, ported from redrum-optimizer-v1.0.1.
 *
 * The port fixes a real bug rather than reproducing it. v1.0.1 ran:
 *
 *   netsh interface ip set dns name="Ethernet" static 8.8.8.8
 *   netsh interface ip add dns name="Ethernet" 8.8.4.4 index=2
 *
 * — the adapter name is hardcoded to "Ethernet", so on any machine connected
 * over Wi-Fi (most laptops) the tweak reported success and changed nothing. It
 * also only ever set IPv4, leaving IPv6 resolvers in place to be used in
 * preference on a dual-stack network, which quietly defeats the point of
 * choosing a DNS provider at all.
 *
 * The `dns-servers` action applies to every physical, connected adapter and sets
 * both families. Reverting hands the adapter back to DHCP.
 */

import type { TweakDef } from '../types'

interface DnsProvider {
  id: string
  risk: 'low'
  ipv4: [string, string]
  ipv6: [string, string]
}

/**
 * Secondary addresses matter: a single resolver means every DNS failure is an
 * outage. v1.0.1 set two for IPv4 and none for IPv6; both families get two here.
 */
const PROVIDERS: DnsProvider[] = [
  {
    id: 'googledns',
    risk: 'low',
    ipv4: ['8.8.8.8', '8.8.4.4'],
    ipv6: ['2001:4860:4860::8888', '2001:4860:4860::8844']
  },
  {
    id: 'cloudflaredns',
    risk: 'low',
    ipv4: ['1.1.1.1', '1.0.0.1'],
    ipv6: ['2606:4700:4700::1111', '2606:4700:4700::1001']
  },
  {
    id: 'quad9dns',
    risk: 'low',
    ipv4: ['9.9.9.9', '149.112.112.112'],
    ipv6: ['2620:fe::fe', '2620:fe::9']
  },
  {
    id: 'opendns',
    risk: 'low',
    ipv4: ['208.67.222.222', '208.67.220.220'],
    ipv6: ['2620:119:35::35', '2620:119:53::53']
  },
  {
    id: 'adguardns',
    risk: 'low',
    ipv4: ['94.140.14.14', '94.140.15.15'],
    ipv6: ['2a10:50c0::ad1:ff', '2a10:50c0::ad2:ff']
  }
]

export const NETWORK_TWEAKS: TweakDef[] = PROVIDERS.map((provider) => ({
  id: provider.id,
  group: 'performance',
  risk: provider.risk,
  labelKey: `tweaks.${provider.id}.label`,
  descriptionKey: `tweaks.${provider.id}.description`,
  requiresAdmin: true,
  exclusiveGroup: 'dns',
  actions: [{ kind: 'dns-servers', ipv4: provider.ipv4, ipv6: provider.ipv6 }]
}))

/** Hands every adapter back to the DNS servers DHCP advertises. */
export const DNS_AUTOMATIC: TweakDef = {
  id: 'dnsautomatic',
  group: 'performance',
  risk: 'low',
  labelKey: 'tweaks.dnsautomatic.label',
  descriptionKey: 'tweaks.dnsautomatic.description',
  requiresAdmin: true,
  exclusiveGroup: 'dns',
  actions: [{ kind: 'dns-servers', ipv4: [], ipv6: [] }]
}
