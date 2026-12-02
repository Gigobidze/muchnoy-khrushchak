import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList } from 'node:net';
import { Readable } from 'node:stream';

const blocked = new BlockList();
for (const [prefix, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
]) blocked.addSubnet(prefix, bits);

export async function pinnedPublicFetch(address, options) {
  const url = new URL(address);
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !/\.[a-z]/i.test(url.hostname)) {
    throw new Error('Требуется публичный адрес сайта.');
  }
  const addresses = await lookup(url.hostname, { family: 4, all: true });
  if (!addresses.length || addresses.some(entry => blocked.check(entry.address))) throw new Error('Требуется публичный адрес сайта.');
  return new Promise((resolve, reject) => {
    const req = request(url, {
      family: 4, autoSelectFamily: false, agent: false, signal: options.signal, headers: options.headers,
      lookup(_host, _options, callback) { callback(null, addresses[0].address, 4); },
    }, response => {
      const status = response.statusCode;
      resolve(new Response([204, 205, 304].includes(status) ? null : Readable.toWeb(response), { status, headers: response.headers }));
      if ([204, 205, 304].includes(status)) response.resume();
    });
    req.once('error', reject);
    req.end();
  });
}
