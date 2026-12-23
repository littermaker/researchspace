import { hash } from './store.js'
export const metrics =
  'IDF1 HOTA MOTA IDP IDR AssA DetA IDSW FP FN Frag MT ML Precision Recall mAP50 mAP50-95 FPS FLOPs Params ADE FDE MSE MAE SSIM PSNR LPIPS FVD'.split(
    ' ',
  )
const lower = (k) => /^(IDSW|FP|FN|Frag|ML|FLOPs|Params|ADE|FDE|MSE|MAE|LPIPS|FVD)$|loss|error/i.test(k)
const e = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const options = (xs, v) => xs.map((x) => `<option ${x === v ? 'selected' : ''}>${e(x)}</option>`).join('')
const unique = (xs) => [...new Set(xs)]
const colors = ['#169477', '#597fec', '#ecab4d', '#a076db', '#d55b6b', '#3fb8c4']
const color = () => getComputedStyle(document.body).getPropertyValue('--muted')
const keys = (r) =>
  unique((r.series?.length ? r.series : [r.metrics || {}]).flatMap((row) => Object.keys(row))).filter(
    (x) => !['epoch', 'step', 'time'].includes(x),
  )
export function chart(el, runs, k, kind = 'line', x = 'epoch', style = '默认') {
  const c = echarts.init(el, null, { renderer: 'svg' })
  const xy = runs.map((r) =>
    (r.series?.length ? r.series : [r.metrics || {}])
      .map((p, i) => [p[x] ?? i + 1, p[k]])
      .filter((p) => Number.isFinite(p[1])),
  )
  const textStyle = {
    color: color(),
    fontFamily: style === '默认' ? 'Segoe UI' : 'Times New Roman',
    fontSize: style === 'IEEE' ? 12 : 14,
  }
  const option = {
    color: style === 'Nature' ? ['#0072B2', '#D55E00', '#009E73', '#CC79A7'] : colors,
    textStyle,
    tooltip: { trigger: 'axis', renderMode: 'richText' },
    legend: { bottom: 0, type: 'scroll', textStyle },
    grid: { left: 12, right: 26, top: 36, bottom: 49, containLabel: true },
    xAxis: {
      type: 'value',
      name: x,
      nameLocation: 'middle',
      nameGap: 24,
      axisLine: { lineStyle: { color: color() } },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      name: k,
      scale: true,
      splitLine: { lineStyle: { type: 'dashed', color: '#89979c36' } },
    },
    series: runs.map((r, i) => ({
      name: r.title,
      type: kind,
      showSymbol: xy[i].length < 10,
      symbolSize: 6,
      data: xy[i],
      lineStyle: { width: 2.4 },
      areaStyle: runs.length === 1 && kind === 'line' ? { opacity: 0.08 } : undefined,
    })),
  }
  if (kind === 'bar') {
    option.xAxis = { type: 'category', data: runs.map((r) => r.title) }
    option.series = [{ name: k, type: 'bar', barMaxWidth: 50, data: xy.map((a) => a.at(-1)?.[1]) }]
  }
  c.setOption(option)
  return c
}
export function plot(root, runs, id, download, toast) {
  if (!runs.length) {
    root.innerHTML =
      '<div class="card empty">请在实验中心导入训练数据。<button data-a="nav" data-id="run" class="primary">前往实验中心</button></div>'
    return
  }
  root.innerHTML = `<div class="stack"><h1>科研绘图</h1><section class="card stack"><div class="actions"><select id="run"><option value="">全部实验</option>${runs.map((r) => `<option value="${r.id}" ${r.id === id ? 'selected' : ''}>${e(r.title)}</option>`).join('')}</select><select id="kind"><option value="line">折线图</option><option value="bar">末次值柱状图</option><option value="scatter">散点图</option></select><label>X <select id="x"></select></label><label>Y <select id="y"></select></label><select id="style">${options(['默认', 'IEEE', 'Nature', 'ACM', 'Elsevier'])}</select></div>
 <div class="chart tall" id="plot"></div><div class="actions">${['SVG', 'PNG', 'CSV', 'XLSX', '绘图配置', 'Python', '打印 / PDF'].map((k) => `<button class="line">${k}</button>`).join('')}</div><small>柱状图取每次实验的最后一条有效数值。导出 Python 时包含绘图数据，需要 Matplotlib。</small></section></div>`
  const $ = (s) => root.querySelector(s)
  let c, data, k, x, kind, style
  function draw(reset) {
    c?.dispose()
    data = runs.filter((r) => !$('#run').value || r.id === $('#run').value)
    const ks = unique(data.flatMap(keys))
    if (reset) {
      $('#x').innerHTML = options(['epoch', ...ks])
      $('#y').innerHTML = options(ks, 'IDF1')
    }
    k = $('#y').value
    x = $('#x').value
    kind = $('#kind').value
    style = $('#style').value
    c = chart($('#plot'), data, k, kind, x, style)
  }
  root.querySelectorAll('select').forEach((s) => (s.onchange = () => draw(s.id === 'run')))
  draw(true)
  root.querySelectorAll('button').forEach(
    (b) =>
      (b.onclick = async () => {
        const t = b.textContent,
          rows = data.flatMap((r) =>
            (r.series?.length ? r.series : [r.metrics || {}])
              .map((v, i) => [r.title, v[x] ?? i + 1, v[k]])
              .filter((a) => Number.isFinite(a[2])),
          )
        if (t === 'SVG') return download(k + '.svg', c.renderToSVGString(), 'image/svg+xml')
        if (t === 'PNG') {
          const a = new Image()
          a.onload = () => {
            const cv = document.createElement('canvas')
            cv.width = a.width * 4
            cv.height = a.height * 4
            const g = cv.getContext('2d')
            g.fillStyle = '#fff'
            g.fillRect(0, 0, cv.width, cv.height)
            g.drawImage(a, 0, 0, cv.width, cv.height)
            cv.toBlob((blob) => download(k + '.png', blob, 'image/png'))
          }
          a.src = c.getDataURL()
          return
        }
        if (t === '绘图配置')
          return download('plot.json', JSON.stringify({ x, k, kind, style, rows }, null, 2))
        if (t === 'Python')
          return download(
            'plot.py',
            `import json, matplotlib.pyplot as plt\nrows,x,y,kind=json.loads(${JSON.stringify(JSON.stringify([rows, x, k, kind]))})\nfor name in dict.fromkeys(a[0] for a in rows):\n    xs,ys=zip(*[a[1:] for a in rows if a[0]==name])\n    if kind=='bar': plt.bar(name,ys[-1])\n    else: (plt.scatter if kind=='scatter' else plt.plot)(xs,ys,label=name)\nif kind!='bar': plt.legend(); plt.xlabel(x)\nplt.ylabel(y)\nplt.tight_layout()\nfor ext in ('svg','pdf','eps','png','tiff'): plt.savefig('figure.'+ext,dpi=600)\n`,
          )
        if (t.includes('PDF')) return window.print()
        await exportTable(t, [['Method', x, k], ...rows], download)
      }),
  )
  return { resize: () => c.resize(), dispose: () => c.dispose() }
}
export async function exportTable(t, rows, dl) {
  if (t === 'XLSX') {
    let w = new ExcelJS.Workbook(),
      s = w.addWorksheet('Results')
    s.addRows(rows)
    s.getRow(1).font = { bold: true }
    s.columns.forEach((c) => (c.width = 23))
    return dl(
      'results.xlsx',
      await w.xlsx.writeBuffer(),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
  }
  if (t === 'LaTeX') {
    const tex = (v) => String(v ?? '').replace(/[&%$#_{}]/g, '\\$&')
    return dl(
      'results.tex',
      '\\begin{tabular}{l' +
        'c'.repeat(rows[0].length - 1) +
        '}\n\\toprule\n' +
        rows.map((r, i) => r.map(tex).join(' & ') + ' \\\\' + (i === 0 ? '\n\\midrule' : '')).join('\n') +
        '\n\\bottomrule\n\\end{tabular}',
    )
  }
  if (t === 'DOCX') {
    const xml = (x) => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + x,
      border = (k) => `<w:${k} w:val="single" w:sz="10"/>`
    const doc = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tblPr><w:tblBorders>${border('top') + border('bottom')}</w:tblBorders></w:tblPr>${rows.map((r, i) => '<w:tr>' + r.map((x) => `<w:tc><w:tcPr>${i ? '' : '<w:tcBorders>' + border('bottom') + '</w:tcBorders>'}</w:tcPr><w:p><w:r><w:t>${e(x)}</w:t></w:r></w:p></w:tc>`).join('') + '</w:tr>').join('')}</w:tbl></w:body></w:document>`
    const pack = {
      '[Content_Types].xml':
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      '_rels/.rels':
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      'word/document.xml': doc,
    }
    return dl(
      'results.docx',
      fflate.zipSync(Object.fromEntries(Object.entries(pack).map(([k, v]) => [k, fflate.strToU8(xml(v))]))),
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    )
  }
  dl('results.csv', '\ufeff' + Papa.unparse(rows, { escapeFormulae: true }), 'text/csv')
}
export function compare(root, arr, dl) {
  const paper = arr[0].type === 'paper',
    ks = unique(arr.flatMap((r) => Object.keys(r.metrics || {})))
  const checks = ['dataset', 'split', 'protocol'],
    ok = checks.every((k) => arr.every((r) => r[k]?.trim() && r[k] === arr[0][k]))
  root.innerHTML = `<div class="stack">${paper ? '' : `<div class="notice">${ok ? '相同数据集、划分与协议 · 粗体最优，下划线次优' : '评测条件缺失或不一致，关闭排名、合并和差值'}</div><div class="actions">主指标 <select>${options(ks, 'IDF1')}</select> 基线 <select>${options(arr.map((x) => x.title))}</select> <label><input type="checkbox" ${ok ? '' : 'disabled'}> 按方法合并种子</label></div>`}<div class="scroll"></div><div class="actions">${['CSV', 'XLSX', 'DOCX', 'LaTeX'].map((k) => `<button class="line">${k}</button>`).join('')}</div></div>`
  let rows
  function draw() {
    const [metric, base] = root.querySelectorAll('select'),
      group = root.querySelector('input')?.checked
    const cols = paper
      ? 'title year detector motion reid association innovation dataset result params flops fps gpu code baseline'.split(
          ' ',
        )
      : ['title', 'dataset', 'split', 'protocol', ...ks]
    let heads = paper
      ? '方法 年份 检测器 运动模型 ReID 关联方式 创新点 数据集 实验结果 参数量 FLOPs FPS 硬件 开源 基线'.split(
          ' ',
        )
      : ['方法', '数据集', '划分', '协议', ...ks.map((k) => k + (lower(k) ? ' ↓' : ' ↑'))]
    let values = arr.map((r) => cols.map((k) => (!paper && ks.includes(k) ? r.metrics?.[k] : r[k]) ?? '—')),
      std = []
    if (group) {
      const groups = new Map()
      for (const r of arr) {
        const key = r.method || r.title
        if (!groups.has(key)) groups.set(key, [])
        groups.get(key).push(r)
      }
      if (
        [...groups.values()].some(
          (g) =>
            g.some((x) => x.seed == null || x.seed === '') ||
            new Set(g.map((x) => String(x.seed))).size !== g.length,
        )
      ) {
        root.querySelector('input').checked = false
        root.querySelector('.scroll').textContent = '请补齐每组互不重复的 Seed 后再合并。'
        rows = null
        return
      }
      values = [...groups].map(([name, g], i) => {
        std[i] = []
        return [
          name + ' (n=' + g.length + ')',
          ...checks.map((k) => g[0][k]),
          ...ks.map((k, j) => {
            let v = g.map((x) => x.metrics?.[k]).filter(Number.isFinite)
            if (v.length !== g.length) return '—'
            let m = v.reduce((a, b) => a + b) / v.length
            std[i][4 + j] = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, v.length - 1))
            return m
          }),
        ]
      })
    }
    if (!paper && ok && metric.value) {
      const k = metric.value,
        j = cols.indexOf(k),
        ref = arr[base.selectedIndex],
        i = group
          ? unique(arr.map((x) => x.method || x.title)).indexOf(ref.method || ref.title)
          : base.selectedIndex,
        b = values[i][j]
      heads.push('Δ ' + k)
      values.forEach((row) =>
        row.push(
          Number.isFinite(row[j]) && Number.isFinite(b)
            ? ((row[j] - b) * (lower(k) ? -1 : 1)).toFixed(3)
            : '—',
        ),
      )
    }
    rows = [
      heads,
      ...values.map((r, i) =>
        r.map((v, j) => (std[i]?.[j] != null ? v.toFixed(3) + ' ± ' + std[i][j].toFixed(3) : v)),
      ),
    ]
    root.querySelector('.scroll').innerHTML =
      '<table><tr>' +
      heads.map((h) => '<th>' + e(h) + '</th>').join('') +
      '</tr>' +
      values
        .map(
          (r, i) =>
            '<tr>' +
            r
              .map((x, j) => {
                const rank =
                  ok && !paper && j >= 4 && j < cols.length
                    ? unique(values.map((a) => a[j]).filter(Number.isFinite))
                        .sort((a, b) => (lower(cols[j]) ? a - b : b - a))
                        .indexOf(x)
                    : -1
                const tag = rank === 0 ? 'strong' : rank === 1 ? 'u' : 'span'
                return `<td><${tag}>${e(rows[i + 1][j])}</${tag}></td>`
              })
              .join('') +
            '</tr>',
        )
        .join('') +
      '</table>'
  }
  root.onchange = draw
  root
    .querySelectorAll('button')
    .forEach((b) => (b.onclick = () => rows && exportTable(b.textContent, rows, dl)))
  draw()
}
export async function importData(f) {
  let raw
  if (/\.xlsx$/i.test(f.name)) {
    const w = new ExcelJS.Workbook()
    await w.xlsx.load(await f.arrayBuffer())
    const rows = w.worksheets[0]
      .getSheetValues()
      .slice(1)
      .map((x) => x.slice(1))
    raw = rows.slice(1).map((r) => Object.fromEntries(rows[0].map((k, i) => [k, r[i]?.result ?? r[i]])))
  } else {
    const text = await f.text()
    if (/\.json$/i.test(f.name)) {
      const j = JSON.parse(text)
      if (j.type === 'run' && j.title)
        return [{ ...j, id: undefined, rev: undefined, parents: undefined, deleted: false }]
      raw = Array.isArray(j) ? j : j.series || [j.metrics || j]
    } else if (/\.txt$/i.test(f.name)) {
      const [h, ...rs] = text
        .trim()
        .split(/\r?\n/)
        .map((x) => x.trim().split(/\s+/))
      raw = rs.map((r) => Object.fromEntries(h.map((k, i) => [k, r[i]])))
    } else
      raw = Papa.parse(text, {
        header: true,
        skipEmptyLines: 'greedy',
        transformHeader: (x) => x.trim(),
      }).data
  }
  const series = raw
    .map((r, i) => ({
      epoch: i + 1,
      ...Object.fromEntries(
        Object.entries(r)
          .filter(([k, v]) => v != null && String(v).trim() && Number.isFinite(+v))
          .map(([k, v]) => [
            k
              .replace(/^metrics\//, '')
              .replace(/\(B\)$/, '')
              .replace(/^precision$/i, 'Precision')
              .replace(/^recall$/i, 'Recall'),
            +v,
          ]),
      ),
    }))
    .filter((x) => Object.keys(x).length > 1)
  if (!series.length) throw Error('未找到数值列')
  const { epoch, ...last } = series.at(-1)
  return [
    { type: 'run', title: f.name.replace(/\.\w+$/, ''), stage: '已完成', metrics: last, series, split: '' },
  ]
}
async function pdf(bytes) {
  const lib = await import('./vendor/pdf.min.mjs')
  lib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href
  return lib.getDocument({ data: bytes.slice(), isEvalSupported: false, useSystemFonts: true }).promise
}
export async function pdfPage(bytes, n, canvas) {
  const doc = await pdf(bytes),
    p = await doc.getPage(n),
    view = p.getViewport({ scale: 1.9 })
  canvas.width = view.width
  canvas.height = view.height
  await p.render({ canvasContext: canvas.getContext('2d'), viewport: view }).promise
  await doc.destroy()
}
export async function parsePapers(f) {
  let arr = []
  if (/\.pdf$/i.test(f.name)) {
    if (f.size > 32 * 1024 * 1024) throw Error('PDF 上限 32 MiB')
    const bytes = new Uint8Array(await f.arrayBuffer()),
      doc = await pdf(bytes),
      info = (await doc.getMetadata()).info,
      pages = []
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i),
        txt = await page.getTextContent()
      pages.push(
        txt.items
          .map((v) => v.str + (v.hasEOL ? '\n' : ' '))
          .join('')
          .trim(),
      )
    }
    await doc.destroy()
    const t = pages.slice(0, 2).join('\n'),
      doi = t.match(/10\.\d{4,9}\/[-._;()/:A-Z0-9]+/i)?.[0]?.replace(/\.$/, '')
    arr = [
      {
        title:
          info.Title || t.split('\n').find((x) => x.length > 15 && x.length < 240) || f.name.slice(0, -4),
        authors: info.Author || '',
        year: t.match(/\b(?:19|20)\d{2}\b/)?.[0] || info.CreationDate?.slice(2, 6),
        doi,
        abstract: t.match(/abstract\s*[:—-]?([\s\S]{50,3000}?)(?:keywords|index terms|introduction)/i)?.[1],
        venue: t.match(/\b(CVPR|ICCV|ECCV|ICLR|NeurIPS|AAAI|ICRA|IROS|TPAMI)\b/i)?.[0],
        code: t.match(/https?:\/\/github\.com\/[\w.-]+\/[\w.-]+/i)?.[0],
        pages,
        file: await hash(bytes),
      },
    ]
  } else if (/\.ris$/i.test(f.name))
    arr = (await f.text())
      .split(/^ER\s*-/m)
      .filter((x) => x.trim())
      .map((s) => {
        const get = (k) =>
          [...s.matchAll(new RegExp('^(?:' + k + ')\\s*-\\s*(.+)$', 'gm'))]
            .map((x) => x[1].trim())
            .join(' and ')
        return {
          title: get('TI|T1'),
          authors: get('AU|A1'),
          year: get('PY|Y1').slice(0, 4),
          venue: get('JO|JF|T2'),
          doi: get('DO'),
          abstract: get('AB|N2'),
          url: get('UR'),
        }
      })
  else if (/\.bib$/i.test(f.name))
    arr = (await f.text())
      .split(/^\s*@\w+\s*[{(]/m)
      .slice(1)
      .map((s) => {
        const get = (k) =>
          s
            .match(
              new RegExp('\\b' + k + '\\s*=\\s*(?:\\{((?:[^{}]|\\{[^{}]*\\})*)\\}|"([^"]*)"|(\\d+))', 'i'),
            )
            ?.slice(1)
            .find(Boolean)
            ?.replace(/[{}]/g, '')
        return {
          title: get('title'),
          authors: get('author'),
          year: get('year'),
          venue: get('journal') || get('booktitle'),
          doi: get('doi'),
          abstract: get('abstract'),
          url: get('url'),
        }
      })
  else return []
  return arr
    .filter((r) => r.title)
    .map((r) => ({
      ...r,
      type: 'paper',
      stage: '待读',
      tags: [
        ['鱼类 MOT', /fish|aquatic/i],
        ['MOT', /track|reid|association/i],
        ['世界模型', /world model|jepa|dreamer|latent dynamics|video prediction/i],
        ['Sim-to-Real', /domain adapt|sim.to.real|randomization/i],
        ['具身智能', /embodied/i],
        ['自动驾驶', /autonomous driving/i],
        ['SLAM', /slam/i],
        ['三维视觉', /3d vision|nerf/i],
      ]
        .filter(([, re]) => re.test(r.title + ' ' + r.abstract))
        .map(([k]) => k)
        .join(', '),
    }))
}
export function graph(root, items, open) {
  root.innerHTML =
    '<section class="card stack"><h2>知识图谱</h2><small>按项目、标签、作者和手动关联连线。拖动节点，滚轮缩放，点击记录编辑。</small><div class="chart tall"></div></section>'
  const c = echarts.init(root.querySelector('.chart')),
    nodes = new Map(),
    links = []
  items.forEach((r) =>
    nodes.set(r.id, {
      id: r.id,
      name: r.title,
      symbolSize: 27,
      itemStyle: { color: colors[['project', 'paper', 'run', 'idea', 'note'].indexOf(r.type)] || colors[0] },
    }),
  )
  for (const r of items) {
    for (const v of [
      r.project,
      ...String(r.tags || '').split(/[,，]/),
      ...String(r.links || '').split(/[,，]/),
      ...String(r.authors || '').split(' and '),
    ]
      .filter(Boolean)
      .map((v) => v.trim())) {
      const id = items.find((x) => x.title === v)?.id || 'tag:' + v
      if (!nodes.has(id)) nodes.set(id, { id, name: v, symbolSize: 15, itemStyle: { color: '#9aadb7' } })
      if (id !== r.id) links.push({ source: r.id, target: id })
    }
  }
  c.setOption({
    series: [
      {
        type: 'graph',
        layout: 'force',
        roam: true,
        draggable: true,
        data: [...nodes.values()],
        links,
        force: { repulsion: 450, edgeLength: 110 },
        label: { show: true, position: 'right', width: 130, overflow: 'truncate', color: color() },
      },
    ],
  })
  c.on('click', (p) => {
    const r = items.find((x) => x.id === p.data.id)
    if (r) open(r)
  })
  return c
}
export function video(root, dl, toast) {
  root.innerHTML = `<section class="card stack"><h2>视频分析 · MOT 回放</h2><small>视频与轨迹只在此设备处理。选择一个视频和多份 MOT 格式 TXT / CSV，请将 GT 文件命名为 00-GT.txt，按文件名排序后首份作为 GT。帧号从 1 开始，FPS 需与视频一致。</small>
 <div class="grid"><label class="field">原始视频<input type="file" accept="video/*" id="vid"></label><label class="field">轨迹结果<input type="file" multiple accept=".csv,.txt" id="tracks"></label></div>
 <div class="actions">FPS <input id="fps" type="number" min="1" value="30" style="width:76px"><select id="rate">${options(['0.25', '0.5', '1', '2'], '1')}</select><button class="line">上一帧</button><button class="primary">播放</button><button class="line">下一帧</button><button class="line">导出 PNG</button></div>
 <div class="row"><input type="range" min="1" max="1" value="1" id="seek" class="grow"><b id="fr">1</b></div><div class="grid" id="frames"></div><div class="notice" id="out">点击检测框查看该 ID 在视频中的轨迹。</div><div id="events" class="stack"></div></section>`
  const $ = (s) => root.querySelector(s),
    v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  let sets = [],
    focus = '',
    raf,
    errors = []
  const fps = () => Math.max(1, +$('#fps').value || 30),
    frame = () => Math.floor(v.currentTime * fps() + 0.001) + 1
  function init() {
    $('#frames').innerHTML = (sets.length ? sets : [{ name: '原始视频' }])
      .map((x) => `<div><b>${e(x.name)}</b><canvas class="frame"></canvas></div>`)
      .join('')
    root.querySelectorAll('canvas').forEach((cv, i) => {
      cv.width = v.videoWidth || 640
      cv.height = v.videoHeight || 360
      cv.onclick = (ev) => {
        let x = (ev.offsetX * cv.width) / cv.clientWidth,
          y = (ev.offsetY * cv.height) / cv.clientHeight
        focus =
          sets[i]?.frames
            .get(frame())
            ?.find(([f, n, a, b, w, h]) => x >= a && x <= a + w && y >= b && y <= b + h)?.[1] ?? ''
        draw()
      }
    })
    draw()
  }
  function draw() {
    if (v.readyState < 2 || !$('#fr')) return
    const n = frame()
    $('#fr').textContent = n
    $('#seek').max = Math.floor(v.duration * fps())
    $('#seek').value = n
    root.querySelectorAll('canvas').forEach((cv, i) => {
      const g = cv.getContext('2d'),
        s = sets[i]
      g.drawImage(v, 0, 0)
      if (!s) return
      g.lineWidth = Math.max(2, cv.width / 650)
      g.font = 'bold ' + Math.max(15, cv.width / 65) + 'px sans-serif'
      for (const [, id, x, y, w, h] of s.frames.get(n) || []) {
        g.strokeStyle = g.fillStyle = colors[Math.abs(id) % colors.length]
        g.strokeRect(x, y, w, h)
        g.fillText('#' + id, x, Math.max(y - 5, 20))
        g.beginPath()
        for (const [t, , a, b, c, d] of s.tracks.get(id))
          if (id === focus || (t <= n && t > n - 35)) g.lineTo(a + c / 2, b + d / 2)
        g.stroke()
      }
      const hit = errors.find((x) => x.frame === n && x.method === s.name)
      if (hit)
        for (const k of ['fp', 'fn'])
          for (const [, , x, y, w, h] of hit[k]) {
            g.strokeStyle = g.fillStyle = k === 'fp' ? '#ff3030' : '#ffde00'
            g.strokeRect(x, y, w, h)
            g.fillText(k.toUpperCase(), x, y + h)
          }
    })
    if (focus !== '')
      $('#out').textContent =
        '选中 ID ' +
        focus +
        ' · ' +
        sets.map((s) => s.name + ' ' + (s.tracks.get(focus)?.length || 0) + ' 帧').join(' / ')
  }
  function loop() {
    if (!$('#fr')) {
      v.pause()
      return
    }
    draw()
    if (!v.paused) raf = requestAnimationFrame(loop)
  }
  v.onloadeddata = init
  v.onseeked = draw
  v.onplay = loop
  v.onpause = () => {
    cancelAnimationFrame(raf)
    if ($('#rate')) root.querySelectorAll('button')[1].textContent = '播放'
  }
  $('#vid').onchange = (ev) => {
    if (v.src) URL.revokeObjectURL(v.src)
    v.src = URL.createObjectURL(ev.target.files[0])
  }
  $('#tracks').onchange = async (ev) => {
    sets = []
    for (const f of [...ev.target.files].sort((a, b) => a.name.localeCompare(b.name))) {
      const frames = new Map(),
        tracks = new Map()
      for (const line of (await f.text()).split(/\r?\n/)) {
        const row = line
          .trim()
          .split(/[,\s]+/)
          .map(Number)
        if (row.length < 6 || !row.slice(0, 6).every(Number.isFinite)) continue
        for (const [m, k] of [
          [frames, row[0]],
          [tracks, row[1]],
        ]) {
          if (!m.has(k)) m.set(k, [])
          m.get(k).push(row)
        }
      }
      sets.push({ name: f.name, frames, tracks })
    }
    errors = diagnose(sets)
    init()
    eventList($('#events'), errors, seek, dl)
  }
  const seek = (n) => {
    v.pause()
    v.currentTime = Math.max(0, (n - 1 + 0.01) / fps())
  }
  $('#seek').oninput = (ev) => seek(+ev.target.value)
  $('#rate').onchange = () => (v.playbackRate = +$('#rate').value)
  $('#fps').onchange = draw
  const [prev, play, next, save] = root.querySelectorAll('button')
  prev.onclick = () => seek(frame() - 1)
  next.onclick = () => seek(frame() + 1)
  play.onclick = () => {
    if (!v.src) return toast('请先打开视频')
    if (v.paused) {
      v.play()
      play.textContent = '暂停'
    } else v.pause()
  }
  save.onclick = () => {
    const cs = [...root.querySelectorAll('canvas')]
    if (!cs.length) return
    const c = document.createElement('canvas')
    c.width = cs[0].width * cs.length
    c.height = cs[0].height + 40
    const g = c.getContext('2d')
    g.font = '24px sans-serif'
    g.fillStyle = 'white'
    g.fillRect(0, 0, c.width, 40)
    g.fillStyle = 'black'
    cs.forEach((cv, i) => {
      g.fillText((sets[i]?.name || 'Video') + ' · ' + frame(), i * cv.width + 10, 28)
      g.drawImage(cv, i * cv.width, 40)
    })
    c.toBlob((b) => dl('frame-' + frame() + '.png', b, 'image/png'))
  }
}
export function diagnose(sets) {
  const gt = sets[0],
    errors = []
  for (const s of sets.slice(1)) {
    const last = new Map()
    for (const n of [...new Set([...gt.frames.keys(), ...s.frames.keys()])].sort((a, b) => a - b)) {
      const a = gt.frames.get(n) || [],
        b = s.frames.get(n) || [],
        pairs = [],
        used = new Set(),
        seen = new Set(),
        switches = [],
        overlap = []
      const iou = ([, , x, y, w, h], [, , u, v, c, d]) => {
        const cross =
          Math.max(0, Math.min(x + w, u + c) - Math.max(x, u)) *
          Math.max(0, Math.min(y + h, v + d) - Math.max(y, v))
        return cross / Math.max(1e-8, w * h + c * d - cross)
      }
      a.forEach((row, i) => {
        b.forEach((p, j) => {
          let v = iou(row, p)
          if (v >= 0.5) pairs.push([v, i, j])
        })
        a.slice(0, i).forEach((p) => {
          if (iou(row, p) > 0.3) overlap.push([row[1], p[1]])
        })
      })
      for (const [, i, j] of pairs.sort((a, b) => b[0] - a[0])) {
        if (seen.has(i) || used.has(j)) continue
        used.add(j)
        seen.add(i)
        const x = a[i][1],
          y = b[j][1]
        if (last.has(x) && last.get(x) !== y) switches.push([x, last.get(x), y])
        last.set(x, y)
      }
      const fp = b.filter((x, j) => !used.has(j)),
        fn = a.filter((x, i) => !seen.has(i))
      if (fp.length || fn.length || switches.length || overlap.length)
        errors.push({ frame: n, method: s.name, fp, fn, switches, overlap })
    }
  }
  return errors
}
function eventList(area, errors, seek, dl) {
  area.innerHTML = `<h3>疑似失败片段 · ${errors.length}</h3><small>贪心 IoU ≥ 0.5 匹配，重叠阈值 0.3。仅用于定位，正式指标请用 TrackEval。</small><div class="actions"><select><option value="switches">ID 切换</option><option value="fp">误检 FP</option><option value="fn">漏检 FN</option><option value="overlap">重叠</option></select><button class="line">导出全部 JSON</button></div><div class="scroll" style="max-height:250px"></div>`
  const select = area.querySelector('select'),
    box = area.querySelector('.scroll')
  function show() {
    const matching = errors.filter((row) => row[select.value].length)
    box.innerHTML =
      '<small>' +
      matching.length +
      ' 个命中，最多显示前 300 项</small>' +
      matching
        .slice(0, 300)
        .map(
          (r) =>
            `<div class="between"><button class="link" data-frame="${r.frame}">跳至帧 ${r.frame}</button><span>${e(r.method)} · ${r[select.value].length} 处 ${select.value === 'switches' ? e(r.switches.map(([id, x, y]) => 'GT ' + id + '：' + x + ' → ' + y).join(' / ')) : ''}</span></div>`,
        )
        .join('')
    box.querySelectorAll('button').forEach(
      (b) =>
        (b.onclick = () => {
          seek(+b.dataset.frame)
          document.querySelector('#frames').scrollIntoView({ block: 'center' })
        }),
    )
  }
  select.onchange = show
  show()
  area.querySelector('button').onclick = () =>
    dl('diagnostics.json', JSON.stringify(errors), 'application/json')
}
