export const uid = () => crypto.randomUUID()
const db = await new Promise((ok, bad) => {
  const r = indexedDB.open('researchspace-v1', 1)
  r.onupgradeneeded = () => ['records', 'files', 'meta'].forEach((k) => r.result.createObjectStore(k))
  r.onsuccess = () => ok(r.result)
  r.onerror = () => bad(r.error)
})
function tx(store, mode, fn) {
  return new Promise((ok, bad) => {
    const t = db.transaction(store, mode),
      q = fn(t.objectStore(store))
    t.oncomplete = () => ok(q?.result)
    t.onabort = () => bad(t.error || Error('本地保存失败'))
  })
}
export const get = (s, k) => tx(s, 'readonly', (o) => o.get(k))
export const all = () => tx('records', 'readonly', (o) => o.getAll())
export const set = (s, k, v) => tx(s, 'readwrite', (o) => o.put(v, k))
export async function save(data) {
  const prev = await get('records', data.id || '')
  if (prev && data.rev !== prev.rev) throw Error('记录已被更新，请刷新后重新编辑')
  const r = {
    ...data,
    id: data.id || uid(),
    rev: uid(),
    parents: prev ? [...(prev.parents || []), prev.rev] : [],
    updated: new Date().toISOString(),
  }
  await replaceIfCurrent(r, prev?.rev)
  return r
}
// Check and replace inside the same transaction across browser tabs.
async function replaceIfCurrent(record, expectedRev) {
  return new Promise((resolve, reject) => {
    const t = db.transaction('records', 'readwrite')
    const store = t.objectStore('records')
    const q = store.get(record.id)
    q.onsuccess = () => {
      if (q.result?.rev !== expectedRev) {
        t.abort()
        return
      }
      store.put(record, record.id)
    }
    t.oncomplete = () => resolve()
    t.onabort = () => reject(t.error || Error('其他标签页更新了记录，请刷新后再试'))
  })
}
export const encode = (bytes) => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 24576)
    s += btoa(String.fromCharCode(...bytes.subarray(i, i + 24576)))
  return s
}
export const decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
export async function hash(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('')
}
export const valid = (r) =>
  r &&
  /^[a-zA-Z0-9_-]{1,90}$/.test(r.id || '') &&
  typeof r.title === 'string' &&
  typeof r.type === 'string' &&
  /^[\w-]{1,80}$/.test(r.rev || '') &&
  Array.isArray(r.parents) &&
  typeof r.updated === 'string' &&
  (!r.file || /^[a-f0-9]{64}$/.test(r.file))
export function relation(a, b) {
  if (!a) return 'pull'
  if (!b) return 'push'
  if (a.rev === b.rev) return 'equal'
  if (a.parents.includes(b.rev)) return 'push'
  if (b.parents.includes(a.rev)) return 'pull'
  return 'conflict'
}
export async function fork(local, remote, importing = false) {
  const id = local.rev + '-copy'
  if (!(await get('records', id)))
    await save({
      ...local,
      id,
      title: '[冲突副本] ' + local.title,
      deleted: false,
      conflict: local.deleted ? '本地曾删除，已保留原内容' : '本地并行修改',
    })
  if (!importing) await replaceIfCurrent(remote, local.rev)
}
export async function sync({ repo, token, bridge }, status) {
  if (!/^[\w-]+\/[\w.-]+$/.test(repo)) throw Error('请填写 GitHub 用户名/仓库名')
  if (!bridge && !token) throw Error('请在同步设置中输入私有仓库令牌')
  async function api(path, body, optional = false) {
    const res = await fetch(
      bridge ? '/bridge' : 'https://api.github.com/repos/' + repo + path,
      bridge
        ? {
            method: 'POST',
            headers: { 'X-RS': '1', 'Content-Type': 'application/json' },
            body: JSON.stringify({ path, body }),
            signal: AbortSignal.timeout(120000),
          }
        : {
            method: body ? 'PUT' : 'GET',
            headers: {
              Authorization: 'Bearer ' + token,
              Accept: 'application/vnd.github+json',
              ...(body ? { 'Content-Type': 'application/json' } : {}),
            },
            redirect: 'error',
            cache: 'no-store',
            body: body ? JSON.stringify(body) : undefined,
            signal: AbortSignal.timeout(120000),
          },
    )
    if (optional && res.status === 404) return null
    if (!res.ok)
      throw Error(
        {
          401: '令牌无效或已过期',
          403: '需要该仓库 Contents 读写权限，或请求已限流',
          404: '无法访问仓库，请检查仓库名和授权',
          409: '云端刚有更新，请再次同步',
          422: '提交冲突或文件过大，请检查后重试',
          502: '本地 GitHub CLI 连接失败，请检查网络或登录状态',
        }[res.status] || 'GitHub 请求失败 ' + res.status,
      )
    return res.json()
  }
  status('核对私有仓库…')
  const info = await api('')
  if (info.private !== true || info.full_name.toLowerCase() !== repo.toLowerCase())
    throw Error('仅允许同步至指定私有仓库')
  const tree = await api('/git/trees/' + encodeURIComponent(info.default_branch) + '?recursive=1')
  if (tree.truncated) throw Error('仓库目录过大，已暂停同步')
  const paths = new Map(tree.tree.filter((x) => x.type === 'blob').map((x) => [x.path, x.sha]))
  const records = new Map((await all()).map((r) => [r.id, r]))
  const ids = new Set([
    ...records.keys(),
    ...Array.from(paths.keys())
      .map((p) => p.match(/^records\/([\w-]+)\.json$/)?.[1])
      .filter(Boolean),
  ])
  const blob = async (sha) => decode((await api('/git/blobs/' + sha)).content)
  async function push(path, bytes) {
    const resp = await api('/contents/' + path, {
      message: 'ResearchSpace sync · ' + path,
      content: encode(bytes),
      ...(paths.has(path) ? { sha: paths.get(path) } : {}),
    })
    paths.set(path, resp.content.sha)
  }
  let up = 0,
    down = 0,
    conflicts = 0,
    i = 0
  async function file(r) {
    if (!r.file) return
    const p = 'pdf/' + r.file + '.pdf',
      bytes = await get('files', r.file)
    if (!bytes) {
      if (!paths.has(p)) throw Error('找不到 PDF 原件，请在来源设备重试')
      const buf = await blob(paths.get(p))
      if ((await hash(buf)) !== r.file) throw Error('PDF 校验失败')
      await set('files', r.file, buf)
    } else if (!paths.has(p)) await push(p, bytes)
  }
  for (const id of ids) {
    status(`同步中 ${++i} / ${ids.size}`)
    const p = 'records/' + id + '.json',
      sha = paths.get(p),
      key = repo + ':' + id,
      a = records.get(id),
      cached = await get('meta', key)
    if (a && sha && cached?.sha === sha && cached.rev === a.rev) {
      await file(a)
      continue
    }
    const b = sha ? JSON.parse(new TextDecoder().decode(await blob(sha))) : null
    if (sha && (!valid(b) || b.id !== id)) throw Error('云端记录格式异常，已停止 ' + id)
    const action = relation(a, b)
    if (a) await file(a)
    if (b) await file(b)
    if ((await get('records', id))?.rev !== a?.rev) throw Error('同步中发生编辑，请重新同步')
    if (action === 'conflict') {
      await fork(a, b)
      conflicts++
      down++
      const copy = await get('records', a.rev + '-copy')
      if (!paths.has('records/' + copy.id + '.json')) {
        await push('records/' + copy.id + '.json', new TextEncoder().encode(JSON.stringify(copy)))
        up++
      }
    } else if (action === 'pull') {
      await replaceIfCurrent(b, a?.rev)
      down++
    } else if (action === 'push') {
      await push(p, new TextEncoder().encode(JSON.stringify(a)))
      up++
    }
    await set('meta', key, { sha: paths.get(p), rev: action === 'push' ? a.rev : b.rev })
  }
  return `上传 ${up} · 下载 ${down} · 冲突副本 ${conflicts}`
}
