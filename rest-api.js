/*
Copyright (c) DotPlanet Technologies, Inc. and contributors.
For Apache 2.0 license see LICENSE.

REST API v1 for the SPA-era fork (P2: scoped expiring API tokens + OpenAPI).

Design:
- One ROUTES table declares every endpoint: method, path (express pattern),
  required scope, summary, params. The SAME table generates
  /api/openapi.json, so the spec can never drift from the implementation.
- Two credentials: the existing login session cookie (full parity, rights as
  live-evaluated) or a bearer API token ("mc1_" + 43 base64url chars).
- Tokens live in the user account document (apitokens[]) and are stored as
  SHA-256 hashes only; a token can never be read back after creation.
  Scopes are checked per request; the owning account's REAL rights are always
  re-evaluated (a token is narrower-than-account, never wider).
- Token create/list/revoke ride the existing authenticated control socket
  (meshuser.js), not REST itself: a stolen token must not mint more tokens.
*/

const common = require('./common.js');
const Crypto = require('crypto');

const TOKEN_PREFIX = 'mc1_';
const SCOPES = ['devices:read', 'devices:control', 'users:read', 'users:write', 'events:read', 'server:read'];

// ROUTES: single source of truth (also rendered as OpenAPI)
// f = function(ctx, req, res) ; ctx = { parent, webserver, user, domain, scope }
const ROUTES = [
  {
    method: 'get', path: '/api/v1/serverinfo', scope: 'server:read', summary: 'Server version and status',
    params: [],
    f: async (ctx, req, res) => {
      const parent = ctx.parent
      json(res, 200, {
        name: parent.config ? (parent.settings.name || parent.args.serverid || 'MeshCentral') : 'MeshCentral',
        version: parent.version,
        node: parent.args.serverid ? parent.args.serverid : null,
        domain: ctx.domain.id,
        uptime: Math.floor(process.uptime()),
        agents: { note: 'live connection telemetry not exposed on REST yet' },
        date: new Date().toISOString()
      })
    }
  },
  {
    method: 'get', path: '/api/v1/devices', scope: 'devices:read', summary: 'List visible devices',
    params: [{ name: 'meshid', in: 'query', schema: { type: 'string' }, required: false, description: 'restrict to one mesh' }],
    f: async (ctx, req, res) => {
      const parent = ctx.webserver // GetAllMeshIdWithRights lives on the webserver obj
      const links = parent.GetAllMeshIdWithRights(ctx.user)
      const isServerAdmin = (ctx.user.siteadmin & 8) !== 0
      if (links.length === 0 && !isServerAdmin) return json(res, 200, { devices: [] }) // empty IN() is a SQL syntax error, short-circuit
      const extraids = isServerAdmin ? null : null   // never [] — dbMergeSqlArray([]) renders 'IN ()'; SERVER-admin sees all, others are covered by links
      parent.db.GetAllTypeNoTypeFieldMeshFiltered(isServerAdmin ? (links.length > 0 ? links : null) : links, extraids, ctx.domain.id, 'node', null, 0, 0, null, (err, docs) => { // skip/limit must be 0, not NULL; admin with no links → null meshes = full enumeration
        if (err) return json(res, 500, { error: 'db' })
        let out = (docs || []).map(publicNode)
        if (req.query.meshid) out = out.filter(d => d.meshid === req.query.meshid)
        json(res, 200, { devices: out })
      })
    }
  },
  {
    method: 'get', path: '/api/v1/devices/:nodeid', scope: 'devices:read', summary: 'Device detail',
    params: [{ name: 'nodeid', in: 'path', schema: { type: 'string' }, required: true }],
    f: async (ctx, req, res) => {
      nodeWithRights(ctx, req.params.nodeid, (node, rights) => {
        if (node == null) return json(res, 404, { error: 'notfound' })
        json(res, 200, { device: publicNode(node), rights })
      })
    }
  },
  {
    method: 'post', path: '/api/v1/devices/:nodeid/power', scope: 'devices:control', summary: 'Power action (2 up, 5 cycle, 8 off, 10 reset, 11-16 advanced, 302 sleep)',
    params: [{ name: 'nodeid', in: 'path', schema: { type: 'string' }, required: true }, { name: 'actiontype', in: 'body', schema: { type: 'integer' }, required: true }],
    f: async (ctx, req, res) => {
      let body = await readBody(req)
      const t = body != null ? body.actiontype : null
      if (typeof t !== 'number') return json(res, 400, { error: 'actiontype required' })
      nodeWithRights(ctx, req.params.nodeid, (node, rights) => {
        if (node == null) return json(res, 404, { error: 'notfound' })
        if ((rights & 8) === 0 && rights !== 4294967295) return json(res, 403, { error: 'forbidden' }) // MESHRIGHT_REMOTECONTROL
        const okSend = sendPower(ctx, node, t)
        json(res, okSend ? 202 : 502, okSend ? { dispatched: true } : { error: 'no channel to device' })
      })
    }
  },
  {
    method: 'get', path: '/api/v1/events', scope: 'events:read', summary: 'Recent event log (caller scope)',
    params: [{ name: 'limit', in: 'query', schema: { type: 'integer', default: 100 }, required: false }],
    f: async (ctx, req, res) => {
      const limit = Math.min(500, Math.max(1, parseInt(req.query.limit) || 100))
      ctx.parent.db.GetUserEventsWithLimit([ctx.user._id], ctx.domain.id, ctx.user._id, limit, (docs) => {
        json(res, 200, { events: docs != null ? docs.slice(0, limit) : [] })
      })
    }
  },
  {
    method: 'get', path: '/api/v1/users', scope: 'users:read', summary: 'List users (site admin)',
    params: [],
    f: async (ctx, req, res) => {
      if ((ctx.user.siteadmin & 2) === 0) return json(res, 403, { error: 'admin required' })
      ctx.parent.db.GetAllType('user', (err, docs) => { docs = (docs || []).map(u => (typeof u === 'string' ? JSON.parse(u) : u)).filter(u => (u != null && typeof u === 'object' && (u.domain == null || u.domain === ctx.domain.id)));
        json(res, 200, { users: (docs || []).map(u => ({ id: u._id, name: u.name, email: u.email, admin: (u.siteadmin & 2) !== 0, disabled: u.disabled === true, created: u.created })) })
      })
    }
  },
  {
    method: 'post', path: '/api/v1/users/:userid/apitoken', scope: null, summary: 'DISABLED - create tokens over the authenticated console socket only',
    params: [],
    f: async (ctx, req, res) => json(res, 405, { error: 'use the web console (Your account -> API tokens)' })
  }
]

function json(res, code, o) { res.set ? res.set('Content-Type', 'application/json') : res.setHeader('Content-Type', 'application/json'); res.status ? res.status(code).end(JSON.stringify(o)) : res.end(JSON.stringify(o)) }
function sha256hex(s) { return Crypto.createHash('sha256').update(s).digest('hex') }
function publicNode(n) {
  return { id: n._id, meshid: n.meshid, name: n.name, os: n.os, icon: n.icon, agent: n.agent, conn: n.conn, lastConnected: n.lastConnected, ip: n.ip ? String(n.ip).split(' ')[0] : undefined, domain: n.domain }
}
function readBody(req) {
  return new Promise((resolve) => {
    if (req.body != null && typeof req.body === 'object') return resolve(req.body)
    let acc = ''
    req.on('data', d => { acc += d; if (acc.length > 65536) { req.destroy(); resolve(null) } })
    req.on('end', () => { try { resolve(JSON.parse(acc)) } catch (e) { resolve(null) } })
    req.on('error', () => resolve(null))
    setTimeout(() => resolve(null), 3000)
  })
}

function countConnectedAgents(ctx) {
  try { return Object.keys(ctx.parent.webserver.wsclients ? ctx.parent.webserver.wsclients : {}).length } catch (e) { return null }
}

function nodeWithRights(ctx, idShort, func) {
  let nodeid = idShort
  if (nodeid.indexOf('/') == -1) nodeid = 'node/' + (ctx.domain.id === '' ? '' : ctx.domain.id) + '/' + nodeid
  ctx.parent.GetNodeWithRights(ctx.domain, ctx.user, nodeid, (node, rights, visible) => func(visible ? node : null, rights == null ? 0 : rights))
}

function sendPower(ctx, node, actiontype) {
  // Mirror meshuser.js 'poweraction' (kept in sync): agent channel for 2-4, AMT event for 3xx/2.
  const parent = ctx.parent
  if (actiontype >= 300 && actiontype < 400) {
    parent.DispatchEvent('*', null, { action: 'amtpoweraction', userid: ctx.user._id, nodeid: node._id, domain: node.domain, powerAction: actiontype })
    return true
  }
  if (actiontype >= 2 && actiontype <= 4) {
    const agent = parent.webserver.wsagents != null ? parent.webserver.wsagents[node._id] : null
    if (agent != null) { try { agent.send(JSON.stringify({ action: 'poweraction', actiontype, userid: ctx.user._id })) ; return true } catch (e) { } }
    return false
  }
  // types 5,8,10 etc: fall through AMT path too (amtmanager filters by uuid)
  if (node.intelamt != null && node.intelamt.uuid != null) { parent.DispatchEvent('*', null, { action: 'amtpoweraction', userid: ctx.user._id, nodeid: node._id, domain: node.domain, powerAction: actiontype }); return true }
  const agent2 = parent.webserver.wsagents != null ? parent.webserver.wsagents[node._id] : null
  if (agent2 != null) { try { agent2.send(JSON.stringify({ action: 'poweraction', actiontype, userid: ctx.user._id })); return true } catch (e) { } }
  return false
}
module.exports.Create = function (webserver, args, parent) {
  const obj = {}
  obj.routes = ROUTES

  function authenticate(req, func) {
    // 1) bearer token
    const auth = req.headers.authorization
    if (auth != null && auth.startsWith('Bearer ')) {
      const token = auth.slice(7).trim()
      if (!token.startsWith(TOKEN_PREFIX)) return func(null)
      const hash = sha256hex(token)
      parent.db.GetAllType('user', (err, users) => {
        if (err || users == null) return func(null)
        for (const raw of (Array.isArray(users) ? users : Object.values(users))) {
          let u = raw
          if (typeof u === 'string') { try { u = JSON.parse(u) } catch (x) { continue } }   // const-rebinding threw silently; use let (coord repro a04c367e)
          if (u == null || typeof u !== 'object' || u.apitokens == null) continue
          for (const tk of u.apitokens) {
            if (tk.key.length !== hash.length) continue
            if (Crypto.timingSafeEqual(Buffer.from(tk.key, 'hex'), Buffer.from(hash, 'hex'))) {
              if (tk.disabled === true) return func(null, { reason: 'disabled' })
              if (tk.expires !== 0 && tk.expires < Date.now()) return func(null, { reason: 'expired' })
              tk.lastuse = Date.now()
              parent.db.Set(u) // persist lastuse — db.Set signature is Set(doc, func); (type,id,doc) crashed inside Set
              req._apiTokenId = tk.id
              return func(u, { tokenScopes: tk.scopes || [] })
            }
          }
        }
        func(null)
      })
      return
    }
    // 2) existing session cookie
    if (req.session != null && typeof req.session.userid === 'string') {
      parent.db.Get(req.session.userid, (err, docs) => {
        if (err || docs == null || docs.length !== 1) return func(null)
        func(docs[0], { cookie: true })
      })
      return
    }
    func(null)
  }

  function domainOf(req) {
    try { const d = obj.getDomainFn(req); return d != null ? d : parent.domain } catch (e) { return parent.domain }
  }

  obj.setup = function (app, getDomainFn) {
    obj.getDomainFn = getDomainFn
    app.get('/api/openapi.json', (req, res) => {
      const spec = {
        openapi: '3.0.3',
        info: { title: 'MeshCentral (fork) REST API', version: parent.version, description: 'Session-cookie or scoped bearer-token auth. Token format mc1_*; created in the web console; scopes: ' + SCOPES.join(', ') + '. Token-mint endpoints are console-only by design.' },
        components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'mc1' }, cookie: { type: 'apiKey', in: 'cookie', name: 'auth' } } },
        paths: {}
      }
      for (const r of ROUTES) {
        const p = r.path.replace(/:([A-Za-z]+)/g, '{$1}')
        if (spec.paths[p] == null) spec.paths[p] = {}
        spec.paths[p][r.method] = {
          summary: r.summary,
          security: [{ bearer: [] }, { cookie: [] }],
          'x-scope': r.scope,
          parameters: (r.params || []).filter(x => x.in !== 'body').map(x => ({ name: x.name, in: x.in, required: x.required === true, schema: x.schema })),
          requestBody: (r.params || []).some(x => x.in === 'body') ? { required: true, content: { 'application/json': { schema: { type: 'object', properties: Object.fromEntries(r.params.filter(x => x.in === 'body').map(x => [x.name, x.schema])) } } } } : undefined,
          responses: { '200': { description: 'ok' }, '202': { description: 'dispatched' }, '401': { description: 'bad credentials' }, '403': { description: 'insufficient scope/rights' }, '404': { description: 'not found' } }
        }
      }
      json(res, 200, spec)
    })

    for (const r of ROUTES) {
      const handler = (req, res) => {
        authenticate(req, (user, meta) => {
          if (user == null) return json(res, 401, { error: 'unauthorized', reason: meta != null ? meta.reason : undefined })
          if (meta.tokenScopes != null) { // token auth: scope-gate
            if (r.scope != null && meta.tokenScopes.indexOf(r.scope) < 0) return json(res, 403, { error: 'missing scope', need: r.scope })
          }
          const dom = domainOf(req)
          r.f({ parent, webserver, user, domain: dom, scope: (meta.tokenScopes != null ? meta.tokenScopes.join(',') : 'session') }, req, res)
        })
      }
      app[r.method](r.path, handler)
      // accept short ids too for :nodeid routes (they arrive as full ids OR bare hex)
    }
  }
  return obj
}

module.exports.SCOPES = SCOPES
module.exports.TOKEN_PREFIX = TOKEN_PREFIX
module.exports.sha256hex = sha256hex
