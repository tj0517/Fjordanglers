/**
 * The local database with a road in front of it (FA-A.43): every call of the panel's production build goes
 * through here, waits, and is written down. The tests set the wait and read the calls back:
 *
 *   POST /__slow?ms=400   every call from now on waits that long before it is passed on
 *   GET  /__calls         the calls since the last DELETE: { path, query, method, from, to } in ms
 *   DELETE /__calls
 *
 * Usage: node slow-database.mjs <port> <address of the local Supabase> [ms]
 */
import { createServer, request } from 'node:http'

const [port, target, ms = '0'] = process.argv.slice(2)
const { hostname, port: targetPort } = new URL(target)
if (hostname !== '127.0.0.1' && hostname !== 'localhost') throw new Error('slow-database: only for a database on this machine')

let wait = Number(ms)
let calls = []

createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost')
  if (url.pathname === '/__slow') {
    wait = Number(url.searchParams.get('ms'))
    return void res.end('ok')
  }
  if (url.pathname === '/__calls') {
    if (req.method === 'DELETE') calls = []
    return void res.end(JSON.stringify(calls))
  }
  const call = { path: url.pathname, query: url.search, method: req.method, from: performance.now(), to: Infinity }
  calls.push(call)
  setTimeout(() => {
    const onward = request({ hostname, port: targetPort, path: req.url, method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode, answer.headers)
      answer.pipe(res)
      answer.on('end', () => { call.to = performance.now() })
    })
    onward.on('error', () => { call.to = performance.now(); res.writeHead(502).end() })
    req.pipe(onward)
  }, wait)
}).listen(Number(port), '127.0.0.1')
